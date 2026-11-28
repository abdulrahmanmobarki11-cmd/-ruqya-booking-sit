import "server-only";
import { db } from "@/lib/db";
import { notifyBooking } from "@/lib/notifications/notify";
import { logBookingEvent } from "./events";
import { MANUAL_PROVIDER } from "./service";

type Actor = { id: string; name: string } | null;

export class ManualPaymentError extends Error {}

/**
 * المنسق يؤكد استلام التحويل البنكي ← يتأكد الحجز (وكل حجوزات الطلب نفسه) وتُرسل رسائل التأكيد.
 * هذه هي «الوسيلة المعتمدة» لتأكيد الدفع في وضع التحويل البنكي: تحقق بشري من مخوّل، مسجّل باسمه.
 * الفحص الآلي للإيصال مؤشر مساعد فقط ولا يؤكد شيئًا بنفسه.
 */
export async function markBookingPaid(bookingId: string, actor: Actor, transferRef: string | null) {
  const ids = await db.transaction().execute(async (trx) => {
    const b = await trx.selectFrom("bookings").select(["id", "status", "group_id"]).where("id", "=", bookingId).forUpdate().executeTakeFirst();
    if (!b) throw new ManualPaymentError("الحجز غير موجود");
    if (b.status !== "pending_payment") throw new ManualPaymentError("الحجز ليس بانتظار الدفع");
    const members = b.group_id
      ? await trx.selectFrom("bookings").select(["id", "reference"]).where("group_id", "=", b.group_id).where("status", "=", "pending_payment").forUpdate().execute()
      : [{ id: b.id, reference: "" }];
    for (const m of members) {
      const p = await trx.selectFrom("payments").select(["id"]).where("booking_id", "=", m.id).where("provider", "=", MANUAL_PROVIDER)
        .where("status", "in", ["pending", "failed"]).executeTakeFirst();
      if (!p) throw new ManualPaymentError("لا توجد عملية تحويل بنكي لهذا الحجز");
      await trx.updateTable("payments").set({
        status: "paid", provider_payment_id: transferRef, provider_status: "confirmed_by_coordinator", updated_at: new Date(),
      }).where("id", "=", p.id).execute();
      await trx.updateTable("bookings").set({
        status: "confirmed", payment_status: "paid", confirmed_at: new Date(), payment_due_at: null, updated_at: new Date(),
      }).where("id", "=", m.id).execute();
      await logBookingEvent(trx, {
        bookingId: m.id, type: "manual_payment_confirmed", from: "pending_payment", to: "confirmed",
        actor: { type: "user", id: actor?.id, name: actor?.name },
        note: `تأكيد استلام التحويل البنكي${transferRef ? ` (مرجع: ${transferRef})` : ""}${members.length > 1 ? ` — يشمل ${members.length} مواعيد في الطلب` : ""}`,
      });
    }
    return members.map((m) => m.id);
  });
  const results = [];
  for (const id of ids) results.push(await notifyBooking(id, "confirmation"));
  return results[0] ?? null;
}

/** لم يسدد العميل في المهلة ← تُلغى مواعيد الطلب كلها وتُتاح لغيره، وتُرسل رسالة الإلغاء. */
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
        status: "cancelled", cancelled_at: new Date(), payment_status: "failed", cancel_reason: "unpaid_deadline", payment_due_at: null, updated_at: new Date(),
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
