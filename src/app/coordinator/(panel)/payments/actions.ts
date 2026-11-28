"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { logBookingEvent } from "@/lib/booking/events";
import { getProvider } from "@/lib/payments";
import { syncPayment } from "@/lib/payments/sync";
import { MANUAL_PROVIDER } from "@/lib/booking/service";
import type { ActionResult } from "@/components/ActionForm";

/**
 * تنفيذ استرداد فعلي عبر واجهة المزوّد الرسمية.
 * يتطلب صلاحية refunds.execute + كتابة رقم الحجز للتأكيد. لا يُستدعى من المساعد الذكي إطلاقًا.
 */
export async function refundAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("refunds.execute");
  const paymentId = String(fd.get("paymentId") ?? "");
  const amountSar = Number(String(fd.get("amount") ?? "").replace(",", "."));
  const confirmRef = String(fd.get("confirmRef") ?? "").trim().toUpperCase();
  const note = String(fd.get("note") ?? "").trim().slice(0, 300);
  if (!Number.isFinite(amountSar) || amountSar <= 0) return { error: "مبلغ غير صالح" };
  const amount = Math.round(amountSar * 100);

  const p = await db.selectFrom("payments").innerJoin("bookings", "bookings.id", "payments.booking_id")
    .select(["payments.id", "payments.provider", "payments.provider_ref", "payments.provider_payment_id", "payments.amount_halalas",
      "payments.refunded_halalas", "payments.status", "bookings.id as bid", "bookings.reference", "bookings.status as bstatus"])
    .where("payments.id", "=", paymentId).executeTakeFirst();
  if (!p) return { error: "العملية غير موجودة" };
  if (confirmRef !== p.reference) return { error: "رقم الحجز المكتوب للتأكيد غير مطابق" };
  if (!["paid", "partially_refunded"].includes(p.status)) return { error: "لا يمكن الاسترداد لعملية بهذه الحالة" };
  const remaining = p.amount_halalas - p.refunded_halalas;
  if (amount > remaining) return { error: `المبلغ يتجاوز المتبقي القابل للاسترداد (${remaining / 100} ريال)` };
  if (p.provider === MANUAL_PROVIDER) {
    // تحويل بنكي: يُنفَّذ الاسترداد خارج النظام (تحويل من الحساب)، ويُسجَّل هنا بمرجعه.
    if (!note) return { error: "اكتب مرجع تحويل الاسترداد في خانة الملاحظة" };
    const refunded = p.refunded_halalas + amount;
    const status = refunded >= p.amount_halalas ? "refunded" : "partially_refunded";
    await db.insertInto("refunds").values({ payment_id: p.id, amount_halalas: amount, status: "succeeded", executed_by: user.id, note, provider_refund_id: "manual" }).execute();
    await db.updateTable("payments").set({ status, refunded_halalas: refunded, updated_at: new Date() }).where("id", "=", p.id).execute();
    await db.updateTable("bookings").set({ payment_status: status }).where("id", "=", p.bid).execute();
    await logBookingEvent(db, { bookingId: p.bid, type: "manual_refund_recorded", actor: { type: "user", id: user.id, name: user.name }, note: `استرداد ${amount / 100} ريال بتحويل بنكي — ${note}` });
    if (status === "refunded" && ["refund_requested", "confirmed", "reschedule_requested"].includes(p.bstatus)) {
      await db.updateTable("bookings").set({ status: "cancelled", cancelled_at: new Date(), cancel_reason: "refunded", updated_at: new Date() }).where("id", "=", p.bid).execute();
      await logBookingEvent(db, { bookingId: p.bid, type: "cancelled_after_refund", from: p.bstatus, to: "cancelled", actor: { type: "system" }, note: "أُلغي الحجز بعد الاسترداد الكامل وأُتيح الموعد" });
    }
    await audit(user, "refund.manual_record", p.reference, { amount });
    revalidatePath("/coordinator/payments");
    redirect(`/coordinator/payments?q=${encodeURIComponent(p.reference)}&notice=refund_done`);
  }
  const provider = getProvider(p.provider);
  if (amount < remaining && !provider.supportsPartialRefund) return { error: "المزوّد لا يدعم الاسترداد الجزئي" };

  const refund = await db.insertInto("refunds").values({ payment_id: p.id, amount_halalas: amount, status: "pending", executed_by: user.id, note: note || null })
    .returning("id").executeTakeFirstOrThrow();
  await db.updateTable("payments").set({ status: "refund_pending", updated_at: new Date() }).where("id", "=", p.id).execute();
  await db.updateTable("bookings").set({ payment_status: "refund_pending" }).where("id", "=", p.bid).execute();
  await audit(user, "refund.execute", p.reference, { amount, provider: p.provider });

  const r = await provider.refund({ providerRef: p.provider_ref, providerPaymentId: p.provider_payment_id, amountHalalas: amount });
  await db.updateTable("refunds").set({ status: r.status === "succeeded" ? "succeeded" : r.status === "failed" ? "failed" : "pending",
    provider_refund_id: r.providerRefundId, error: r.error }).where("id", "=", refund.id).execute();

  if (r.status === "failed") {
    await db.updateTable("payments").set({ status: p.status, updated_at: new Date() }).where("id", "=", p.id).execute();
    await db.updateTable("bookings").set({ payment_status: p.status }).where("id", "=", p.bid).execute();
    await logBookingEvent(db, { bookingId: p.bid, type: "refund_failed", actor: { type: "user", id: user.id, name: user.name }, note: r.error });
    revalidatePath("/coordinator/payments");
    return { error: `رفض المزوّد الاسترداد: ${r.error}` };
  }
  await logBookingEvent(db, { bookingId: p.bid, type: "refund_requested_provider", actor: { type: "user", id: user.id, name: user.name },
    note: `استرداد ${amount / 100} ريال${note ? ` — ${note}` : ""}`, data: { amount } });

  // تأكيد النتيجة من المزوّد نفسه
  await db.updateTable("payments").set({ status: p.status }).where("id", "=", p.id).execute();
  try { await syncPayment(p.provider, p.provider_ref, "admin"); } catch { /* يبقى قيد الاسترداد */ }
  const after = await db.selectFrom("payments").select(["status", "refunded_halalas"]).where("id", "=", p.id).executeTakeFirstOrThrow();
  if (after.refunded_halalas === p.refunded_halalas) {
    await db.updateTable("payments").set({ status: "refund_pending" }).where("id", "=", p.id).execute();
    await db.updateTable("bookings").set({ payment_status: "refund_pending" }).where("id", "=", p.bid).execute();
  } else if (after.status === "refunded" && ["refund_requested", "confirmed", "reschedule_requested"].includes(p.bstatus)) {
    await db.updateTable("bookings").set({ status: "cancelled", cancelled_at: new Date(), cancel_reason: "refunded", updated_at: new Date() }).where("id", "=", p.bid).execute();
    await logBookingEvent(db, { bookingId: p.bid, type: "cancelled_after_refund", from: p.bstatus, to: "cancelled", actor: { type: "system" }, note: "أُلغي الحجز بعد الاسترداد الكامل وأُعيد الموعد للمتاح" });
  }
  revalidatePath("/coordinator/payments");
  redirect(`/coordinator/payments?q=${encodeURIComponent(p.reference)}&notice=${after.refunded_halalas === p.refunded_halalas ? "refund_pending" : "refund_done"}`);
}

export async function reconcileAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("payments.view");
  const id = String(fd.get("paymentId") ?? "");
  const p = await db.selectFrom("payments").select(["provider", "provider_ref"]).where("id", "=", id).executeTakeFirst();
  if (!p) return { error: "غير موجود" };
  if (p.provider === MANUAL_PROVIDER) return { error: "التحويل البنكي لا يُطابَق آليًا؛ يؤكده المنسق من صفحة «بانتظار الدفع»." };
  try {
    const outcome = await syncPayment(p.provider, p.provider_ref, "admin");
    await audit(user, "payment.reconcile", p.provider_ref, { outcome });
    revalidatePath("/coordinator/payments");
    return { ok: `تمت المطابقة مع المزوّد: ${outcome}` };
  } catch (e) {
    return { error: `تعذرت المطابقة: ${(e as Error).message}` };
  }
}
