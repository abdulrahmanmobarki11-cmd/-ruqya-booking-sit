import "server-only";
import { db } from "@/lib/db";
import { logBookingEvent } from "@/lib/booking/events";
import { notifyBooking } from "@/lib/notifications/notify";
import { getProvider } from "./index";
import type { ProviderPaymentState } from "./types";

export type SyncOutcome =
  | "unknown_payment" | "mismatch" | "no_change" | "confirmed" | "paid_late_reactivated" | "paid_late_needs_review"
  | "failed" | "refund_updated" | "still_pending";

/**
 * يطابق حالة الدفع مع المزوّد. هذا هو المسار الوحيد الذي يؤكد الحجز.
 * المصدر دائمًا fetchStatus (استعلام موثّق بالمفتاح السري)، وليس صفحة العودة ولا محتوى الإشعار.
 */
export async function syncPayment(providerId: string, providerRef: string, source: "webhook" | "reconcile" | "admin"): Promise<SyncOutcome> {
  const payment = await db.selectFrom("payments").selectAll()
    .where("provider", "=", providerId).where("provider_ref", "=", providerRef).executeTakeFirst();
  if (!payment) return "unknown_payment";
  const provider = getProvider(providerId);
  const state: ProviderPaymentState = await provider.fetchStatus(providerRef);

  if (state.amountHalalas !== payment.amount_halalas || state.currency !== payment.currency ||
      (state.bookingId && state.bookingId !== payment.booking_id)) {
    await logBookingEvent(db, {
      bookingId: payment.booking_id, type: "payment_mismatch", actor: { type: "system" },
      note: "بيانات المزوّد لا تطابق الحجز (المبلغ/العملة/رقم الحجز). لم يُؤكَّد الحجز.",
      data: { providerAmount: state.amountHalalas, expected: payment.amount_halalas, currency: state.currency },
    });
    await db.updateTable("bookings").set({ needs_review: true, review_note: "عدم تطابق بيانات الدفع مع المزوّد" })
      .where("id", "=", payment.booking_id).execute();
    return "mismatch";
  }

  let outcome: SyncOutcome = "no_change";
  let sendConfirmation = false;

  await db.transaction().execute(async (trx) => {
    const p = await trx.selectFrom("payments").selectAll().where("id", "=", payment.id).forUpdate().executeTakeFirstOrThrow();
    const b = await trx.selectFrom("bookings").selectAll().where("id", "=", p.booking_id).forUpdate().executeTakeFirstOrThrow();
    const actor = { type: "provider" as const, name: provider.label };

    if (state.status === "paid" && (p.status === "pending" || p.status === "failed")) {
      await trx.updateTable("payments").set({
        status: "paid", provider_payment_id: state.providerPaymentId, method: state.method, provider_status: state.rawStatus, updated_at: new Date(),
      }).where("id", "=", p.id).execute();

      if (b.status === "pending_payment") {
        await trx.updateTable("bookings").set({
          status: "confirmed", payment_status: "paid", hold_expires_at: null, confirmed_at: new Date(), updated_at: new Date(),
        }).where("id", "=", b.id).execute();
        await logBookingEvent(trx, { bookingId: b.id, type: "payment_confirmed", from: b.status, to: "confirmed", actor, note: `تأكيد عبر ${source}` });
        outcome = "confirmed"; sendConfirmation = true;
      } else if (b.status === "cancelled") {
        // دُفع بعد انتهاء المهلة: نحاول استعادة الموعد إن كان ما يزال شاغرًا (قيد قاعدة البيانات هو الحَكَم).
        await trx.updateTable("bookings").set({ payment_status: "paid", updated_at: new Date() }).where("id", "=", b.id).execute();
        outcome = "paid_late_needs_review";
      } else {
        await trx.updateTable("bookings").set({ payment_status: "paid", updated_at: new Date() }).where("id", "=", b.id).execute();
        await logBookingEvent(trx, { bookingId: b.id, type: "payment_paid", actor, note: `دفعة مؤكدة لحجز بحالة ${b.status}` });
      }
    } else if (state.status === "failed" && p.status === "pending") {
      await trx.updateTable("payments").set({ status: "failed", provider_status: state.rawStatus, updated_at: new Date() }).where("id", "=", p.id).execute();
      if (b.status === "pending_payment") {
        await trx.updateTable("bookings").set({
          status: "cancelled", cancelled_at: new Date(), payment_status: "failed", cancel_reason: "payment_failed", hold_expires_at: null, updated_at: new Date(),
        }).where("id", "=", b.id).execute();
        await logBookingEvent(trx, { bookingId: b.id, type: "payment_failed", from: b.status, to: "cancelled", actor, note: "فشل الدفع وأُعيد الموعد للمتاح" });
      }
      outcome = "failed";
    } else if ((state.status === "refunded" || state.status === "partially_refunded") && state.refundedHalalas !== p.refunded_halalas) {
      await trx.updateTable("payments").set({
        status: state.status, refunded_halalas: state.refundedHalalas, provider_status: state.rawStatus, updated_at: new Date(),
      }).where("id", "=", p.id).execute();
      await trx.updateTable("bookings").set({ payment_status: state.status, updated_at: new Date() }).where("id", "=", b.id).execute();
      await logBookingEvent(trx, { bookingId: b.id, type: "refund_synced", actor, data: { refundedHalalas: state.refundedHalalas } });
      outcome = "refund_updated";
    } else if (state.status === "pending") {
      outcome = "still_pending";
    }
  });

  if ((outcome as SyncOutcome) === "paid_late_needs_review") {
    try {
      await db.updateTable("bookings")
        .set({ status: "confirmed", cancel_reason: null, confirmed_at: new Date(), updated_at: new Date() })
        .where("id", "=", payment.booking_id).where("status", "=", "cancelled").execute();
      await logBookingEvent(db, { bookingId: payment.booking_id, type: "paid_late_reactivated", from: "cancelled", to: "confirmed", actor: { type: "system" },
        note: "وصل الدفع بعد انتهاء المهلة وكان الموعد ما يزال شاغرًا فأُعيد تأكيده" });
      outcome = "paid_late_reactivated"; sendConfirmation = true;
    } catch (e) {
      if ((e as { code?: string }).code !== "23P01") throw e;
      await db.updateTable("bookings").set({
        needs_review: true, review_note: "تم الدفع بعد انتهاء مهلة الحجز وكان الموعد قد حُجز لعميل آخر — يلزم التواصل مع العميل لإعادة الجدولة أو الاسترداد",
      }).where("id", "=", payment.booking_id).execute();
      await logBookingEvent(db, { bookingId: payment.booking_id, type: "paid_late_conflict", actor: { type: "system" },
        note: "دفع متأخر والموعد محجوز لغيره — يحتاج مراجعة" });
    }
  }

  if (sendConfirmation as boolean) {
    try { await notifyBooking(payment.booking_id, "confirmation"); } catch { /* تُسجَّل الحالة داخل notify */ }
  }
  return outcome;
}
