import "server-only";
import { db } from "@/lib/db";
import { notifyBooking } from "@/lib/notifications/notify";
import { logBookingEvent } from "./events";
import { MANUAL_PROVIDER } from "./service";

type Actor = { id: string; name: string } | null;

export class ManualPaymentError extends Error {}

/**
 * المنسق يؤكد استلام التحويل البنكي ← يتأكد الحجز وتُرسل رسالة التأكيد (آليًا إن كان واتساب مفعّلًا).
 * هذه هي «الوسيلة المعتمدة» لتأكيد الدفع في وضع التحويل البنكي: تحقق بشري من مخوّل، مسجّل باسمه.
 */
export async function markBookingPaid(bookingId: string, actor: Actor, transferRef: string | null) {
  await db.transaction().execute(async (trx) => {
    const b = await trx.selectFrom("bookings").select(["id", "status"]).where("id", "=", bookingId).forUpdate().executeTakeFirst();
    if (!b) throw new ManualPaymentError("الحجز غير موجود");
    if (b.status !== "pending_payment") throw new ManualPaymentError("الحجز ليس بانتظار الدفع");
    const p = await trx.selectFrom("payments").select(["id"]).where("booking_id", "=", bookingId).where("provider", "=", MANUAL_PROVIDER)
      .where("status", "in", ["pending", "failed"]).executeTakeFirst();
    if (!p) throw new ManualPaymentError("لا توجد عملية تحويل بنكي لهذا الحجز");
    await trx.updateTable("payments").set({
      status: "paid", provider_payment_id: transferRef, provider_status: "confirmed_by_coordinator", updated_at: new Date(),
    }).where("id", "=", p.id).execute();
    await trx.updateTable("bookings").set({
      status: "confirmed", payment_status: "paid", confirmed_at: new Date(), payment_due_at: null, updated_at: new Date(),
    }).where("id", "=", bookingId).execute();
    await logBookingEvent(trx, {
      bookingId, type: "manual_payment_confirmed", from: "pending_payment", to: "confirmed",
      actor: { type: "user", id: actor?.id, name: actor?.name }, note: `تأكيد استلام التحويل البنكي${transferRef ? ` (مرجع: ${transferRef})` : ""}`,
    });
  });
  return notifyBooking(bookingId, "confirmation");
}

/** لم يسدد العميل في المهلة ← يُلغى الموعد ويُتاح لغيره، وتُرسل رسالة الإلغاء. */
export async function markBookingUnpaid(bookingId: string, actor: Actor, source: "coordinator" | "auto" = "coordinator") {
  await db.transaction().execute(async (trx) => {
    const b = await trx.selectFrom("bookings").select(["id", "status"]).where("id", "=", bookingId).forUpdate().executeTakeFirst();
    if (!b) throw new ManualPaymentError("الحجز غير موجود");
    if (b.status !== "pending_payment") throw new ManualPaymentError("الحجز ليس بانتظار الدفع");
    await trx.updateTable("payments").set({ status: "failed", provider_status: "unpaid_deadline", updated_at: new Date() })
      .where("booking_id", "=", bookingId).where("status", "=", "pending").execute();
    await trx.updateTable("bookings").set({
      status: "cancelled", cancelled_at: new Date(), payment_status: "failed", cancel_reason: "unpaid_deadline", payment_due_at: null, updated_at: new Date(),
    }).where("id", "=", bookingId).execute();
    await logBookingEvent(trx, {
      bookingId, type: "cancelled_unpaid", from: "pending_payment", to: "cancelled",
      actor: source === "auto" ? { type: "system" } : { type: "user", id: actor?.id, name: actor?.name },
      note: "أُلغي لعدم السداد في الوقت المحدد، وأُتيح الموعد لغيره",
    });
  });
  return notifyBooking(bookingId, "cancellation");
}
