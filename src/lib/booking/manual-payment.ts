import "server-only";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { decrypt } from "@/lib/crypto";
import { appUrl } from "@/lib/env";
import { notifyBooking } from "@/lib/notifications/notify";
import { waLink } from "@/lib/notifications/templates";
import { logBookingEvent } from "./events";
import { isRejectReason, REJECT_REASONS } from "./payment-stage";
import { MANUAL_PROVIDER } from "./service";

type Actor = { id: string; name: string } | null;

export class ManualPaymentError extends Error {}

export interface ConfirmChecks {
  /** المنسق تحقق أن اسم المحوّل ظاهر في الإيصال */
  nameVisible?: boolean;
  /** المنسق تحقق أن تاريخ الحوالة ظاهر في الإيصال */
  dateVisible?: boolean;
  /** سبب استثنائي يُسجَّل إن لم يتحقق الشرطان أو لم يوجد إيصال */
  exceptionReason?: string | null;
}

/**
 * المنسق يؤكد وصول التحويل ← يتأكد الحجز (وكل حجوزات الطلب نفسه) وتُرسل رسائل التأكيد.
 * هذه هي الوسيلة الوحيدة لتأكيد الدفع بالتحويل: قرار بشري من مخوّل بعد التحقق من وصول المبلغ.
 * إن لم يكن هناك إيصال، أو لم يؤكد المنسق ظهور اسم المحوّل وتاريخ الحوالة، يلزم سبب استثنائي يُسجَّل في سجل التدقيق.
 */
export async function markBookingPaid(bookingId: string, actor: Actor, transferRef: string | null, checks: ConfirmChecks = {}) {
  const exception = (checks.exceptionReason ?? "").trim().slice(0, 300);
  const result = await db.transaction().execute(async (trx) => {
    const b = await trx.selectFrom("bookings").select(["id", "status", "group_id", "reference"]).where("id", "=", bookingId).forUpdate().executeTakeFirst();
    if (!b) throw new ManualPaymentError("الحجز غير موجود");
    if (b.status !== "pending_payment") throw new ManualPaymentError("الحجز ليس بانتظار الدفع");
    const members = b.group_id
      ? await trx.selectFrom("bookings").select(["id", "reference"]).where("group_id", "=", b.group_id).where("status", "=", "pending_payment").orderBy("slot_start").forUpdate().execute()
      : [{ id: b.id, reference: b.reference }];
    const leadId = b.group_id
      ? (await trx.selectFrom("bookings").select("id").where("group_id", "=", b.group_id).orderBy("slot_start").executeTakeFirstOrThrow()).id
      : b.id;
    const receipt = await trx.selectFrom("payment_receipts").select(["id"]).where("booking_id", "=", leadId).where("review_status", "=", "pending")
      .orderBy("created_at", "desc").executeTakeFirst();
    const verified = Boolean(receipt && checks.nameVisible && checks.dateVisible);
    if (!verified && exception.length < 10) {
      throw new ManualPaymentError(receipt
        ? "أكّد أن اسم المحوّل وتاريخ الحوالة ظاهران في الإيصال، أو اكتب سببًا استثنائيًا (10 أحرف على الأقل) يُسجَّل في سجل التدقيق."
        : "لا يوجد إيصال مرفوع بانتظار المراجعة. لتأكيد الدفع دون إيصال اكتب سببًا استثنائيًا (10 أحرف على الأقل) يُسجَّل في سجل التدقيق.");
    }
    for (const m of members) {
      const p = await trx.selectFrom("payments").select(["id"]).where("booking_id", "=", m.id).where("provider", "=", MANUAL_PROVIDER)
        .where("status", "in", ["pending", "failed"]).executeTakeFirst();
      if (!p) throw new ManualPaymentError("لا توجد عملية تحويل بنكي لهذا الحجز");
      await trx.updateTable("payments").set({
        status: "paid", provider_payment_id: transferRef, provider_status: "confirmed_by_coordinator", updated_at: new Date(),
      }).where("id", "=", p.id).execute();
      await trx.updateTable("bookings").set({
        status: "confirmed", payment_status: "paid", confirmed_at: new Date(), payment_due_at: null, payment_stage: null, updated_at: new Date(),
      }).where("id", "=", m.id).execute();
      await logBookingEvent(trx, {
        bookingId: m.id, type: "manual_payment_confirmed", from: "pending_payment", to: "confirmed",
        actor: { type: "user", id: actor?.id, name: actor?.name },
        note: `تأكيد وصول التحويل البنكي${transferRef ? ` (مرجع: ${transferRef})` : ""}${members.length > 1 ? ` — يشمل ${members.length} مواعيد في الطلب` : ""}${verified ? "" : ` — استثناء: ${exception}`}`,
      });
    }
    if (receipt) {
      await trx.updateTable("payment_receipts").set({ review_status: "accepted", reviewed_by: actor?.id ?? null, reviewed_at: new Date() })
        .where("id", "=", receipt.id).execute();
    }
    return { ids: members.map((m) => m.id), reference: members[0].reference, verified, receiptId: receipt?.id ?? null };
  });
  if (!result.verified) {
    await audit(actor, "booking.manual_paid_exception", result.reference, { reason: exception, hadReceipt: Boolean(result.receiptId) });
  }
  if (result.receiptId) await audit(actor, "receipt.accept", result.receiptId, { booking: result.reference });
  const results = [];
  for (const id of result.ids) results.push(await notifyBooking(id, "confirmation"));
  return results[0] ?? null;
}

/**
 * رفض الإيصال وطلب إعادة رفعه: المرحلة ← «الإيصال غير واضح — مطلوب إعادة الرفع».
 * يعيد رسالة واتساب جاهزة للعميل (تُرسل يدويًا؛ لا ندّعي الإرسال الآلي).
 */
export async function rejectReceipt(bookingId: string, actor: Actor, reasonKey: string, note: string | null) {
  if (!isRejectReason(reasonKey)) throw new ManualPaymentError("اختر سبب الرفض");
  const extra = (note ?? "").trim().slice(0, 200);
  if (reasonKey === "other" && extra.length < 5) throw new ManualPaymentError("اكتب سبب الرفض");
  const out = await db.transaction().execute(async (trx) => {
    const b = await trx.selectFrom("bookings").select(["id", "status", "group_id", "reference"]).where("id", "=", bookingId).forUpdate().executeTakeFirst();
    if (!b) throw new ManualPaymentError("الحجز غير موجود");
    if (b.status !== "pending_payment") throw new ManualPaymentError("الحجز ليس بانتظار الدفع");
    const members = b.group_id
      ? await trx.selectFrom("bookings").selectAll().where("group_id", "=", b.group_id).orderBy("slot_start").execute()
      : [await trx.selectFrom("bookings").selectAll().where("id", "=", b.id).executeTakeFirstOrThrow()];
    const lead = members[0];
    const receipt = await trx.selectFrom("payment_receipts").select(["id"]).where("booking_id", "=", lead.id).where("review_status", "=", "pending")
      .orderBy("created_at", "desc").executeTakeFirst();
    if (!receipt) throw new ManualPaymentError("لا يوجد إيصال بانتظار المراجعة لرفضه");
    const reasonText = REJECT_REASONS[reasonKey][0] + (extra ? ` — ${extra}` : "");
    await trx.updateTable("payment_receipts").set({ review_status: "rejected", review_reason: reasonText, reviewed_by: actor?.id ?? null, reviewed_at: new Date() })
      .where("id", "=", receipt.id).execute();
    await trx.updateTable("bookings").set({ payment_stage: "receipt_rejected", updated_at: new Date() })
      .where("id", "in", members.filter((m) => m.status === "pending_payment").map((m) => m.id)).execute();
    await logBookingEvent(trx, {
      bookingId: lead.id, type: "receipt_rejected", actor: { type: "user", id: actor?.id, name: actor?.name },
      note: `رُفض الإيصال وطُلب إعادة رفعه: ${reasonText}`,
    });
    return { lead, receiptId: receipt.id, reasonText, reasonKey, extra };
  });
  await audit(actor, "receipt.reject", out.receiptId, { booking: out.lead.reference, reason: out.reasonKey });
  return { waUrl: await reuploadRequestLink(out.lead.id) };
}

/** رسالة واتساب جاهزة تطلب إيصالًا بديلًا، بلغة العميل، مع رابط صفحة طلبه الخاصة. */
export async function reuploadRequestLink(bookingId: string): Promise<string | null> {
  const b = await db.selectFrom("bookings").selectAll().where("id", "=", bookingId).executeTakeFirst();
  if (!b || b.customer_phone === "—") return null;
  const group = b.group_id ? await db.selectFrom("booking_groups").select(["lead_reference", "access_token_enc"]).where("id", "=", b.group_id).executeTakeFirst() : null;
  const r = await db.selectFrom("payment_receipts").select(["review_reason"]).where("booking_id", "=", bookingId).where("review_status", "=", "rejected")
    .orderBy("reviewed_at", "desc").executeTakeFirst();
  let token: string | null = null;
  try { token = group?.access_token_enc ? decrypt(group.access_token_enc) : null; } catch { token = null; }
  const ref = group?.lead_reference ?? b.reference;
  const link = token ? `${appUrl()}/booking/status?ref=${encodeURIComponent(ref)}&t=${encodeURIComponent(token)}#receipt` : `${appUrl()}/contact`;
  const reason = r?.review_reason ?? "";
  const en = b.lang === "en";
  const enReason = Object.values(REJECT_REASONS).find(([ar]) => reason.startsWith(ar))?.[1] ?? reason;
  const text = en
    ? `Hello ${b.customer_name},\nWe could not accept the transfer receipt for booking ${ref}${enReason ? ` (${enReason})` : ""}.\nPlease upload a clear receipt showing the sender's name and the transfer date:\n${link}\nYour booking is confirmed only after the coordinator verifies the payment.`
    : `السلام عليكم ${b.customer_name}،\nتعذّر اعتماد إيصال التحويل للحجز ${ref}${reason ? ` (${reason})` : ""}.\nيرجى إرفاق إيصال تحويل واضح يظهر فيه اسم الشخص الذي أجرى التحويل وتاريخ الحوالة:\n${link}\nلا يُعتمد الحجز حتى يراجع المنسق الإيصال ويتأكد من وصول المبلغ.`;
  return waLink(b.customer_phone, text);
}

/** لم يسدد العميل في المهلة (أو قرر المنسق الإلغاء) ← تُلغى مواعيد الطلب كلها وتُتاح لغيره، وتُرسل رسالة الإلغاء. */
export async function markBookingUnpaid(bookingId: string, actor: Actor, source: "coordinator" | "auto" = "coordinator") {
  const ids = await db.transaction().execute(async (trx) => {
    const b = await trx.selectFrom("bookings").select(["id", "status", "group_id"]).where("id", "=", bookingId).forUpdate().executeTakeFirst();
    if (!b) throw new ManualPaymentError("الحجز غير موجود");
    if (b.status !== "pending_payment") throw new ManualPaymentError("الحجز ليس بانتظار الدفع");
    const members = b.group_id
      ? (await trx.selectFrom("bookings").select("id").where("group_id", "=", b.group_id).where("status", "=", "pending_payment").forUpdate().execute()).map((x) => x.id)
      : [b.id];
    for (const id of members) {
      await trx.updateTable("payments").set({ status: "failed", provider_status: "unpaid_deadline", updated_at: new Date() })
        .where("booking_id", "=", id).where("status", "=", "pending").execute();
      await trx.updateTable("bookings").set({
        status: "cancelled", cancelled_at: new Date(), payment_status: "failed", cancel_reason: "unpaid_deadline", payment_due_at: null, payment_stage: null, updated_at: new Date(),
      }).where("id", "=", id).execute();
      await logBookingEvent(trx, {
        bookingId: id, type: "cancelled_unpaid", from: "pending_payment", to: "cancelled",
        actor: source === "auto" ? { type: "system" } : { type: "user", id: actor?.id, name: actor?.name },
        note: "أُلغي لعدم السداد في الوقت المحدد، وأُتيح الموعد لغيره",
      });
    }
    return members;
  });
  const results = [];
  for (const id of ids) results.push(await notifyBooking(id, "cancellation"));
  return results[0] ?? null;
}
