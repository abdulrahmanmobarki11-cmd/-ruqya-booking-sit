import "server-only";
import { sql } from "kysely";
import fs from "node:fs/promises";
import { db } from "@/lib/db";
import { releaseExpiredHolds } from "@/lib/booking/availability";
import { notifyBooking } from "@/lib/notifications/notify";
import { syncPayment } from "@/lib/payments/sync";
import { cleanupRateLimits } from "@/lib/ratelimit";
import { getSetting } from "@/lib/settings";
import { markBookingUnpaid } from "@/lib/booking/manual-payment";
import { ensureWeeklyNotices } from "@/lib/schedule/notices";
import { MANUAL_PROVIDER } from "@/lib/booking/service";

/** المهام الدورية — تُشغَّل عبر /api/cron/tick من جدولة خارجية (كل 5 دقائق مثلًا). */
export async function runTick() {
  const report: Record<string, number> = {};
  // مطابقة الدفعات المعلقة مع المزوّد قبل تحرير المواعيد (في حال تأخر الإشعار)
  const pending = await db.selectFrom("payments").innerJoin("bookings", "bookings.id", "payments.booking_id")
    .select(["payments.provider", "payments.provider_ref"])
    .where("payments.status", "=", "pending").where("bookings.status", "=", "pending_payment")
    .where("payments.provider", "!=", MANUAL_PROVIDER).limit(50).execute();
  let reconciled = 0;
  for (const p of pending) { try { await syncPayment(p.provider, p.provider_ref, "reconcile"); reconciled++; } catch { /* تجاهل */ } }
  report.reconciled = reconciled;
  report.expiredHolds = await releaseExpiredHolds();

  // التحويل البنكي: لا إلغاء آلي إلا إن فعّله المنسق صراحة
  const bookingCfg = await getSetting("booking");
  if (bookingCfg.autoCancelUnpaid) {
    const overdue = await db.selectFrom("bookings").select("id")
      .where("status", "=", "pending_payment").where("payment_due_at", "<", new Date()).limit(100).execute();
    for (const o of overdue) { try { await markBookingUnpaid(o.id, null, "auto"); } catch { /* تغيّرت حالته */ } }
    report.autoCancelledUnpaid = overdue.length;
  }

  const booking = bookingCfg;
  const due = await db.selectFrom("bookings").select("id")
    .where("status", "=", "confirmed").where("reminder_sent_at", "is", null).where("is_demo", "=", false)
    .where("slot_start", ">", new Date())
    .where("slot_start", "<=", new Date(Date.now() + booking.reminderHoursBefore * 3600_000))
    .limit(100).execute();
  for (const b of due) {
    await notifyBooking(b.id, "reminder");
    await db.updateTable("bookings").set({ reminder_sent_at: new Date() }).where("id", "=", b.id).execute();
  }
  report.reminders = due.length;

  // حذف المرفقات المنتهية
  const expired = await db.selectFrom("customer_requests").select(["id", "attachment_path"])
    .where("attachment_path", "is not", null).where("attachment_expires_at", "<", new Date()).execute();
  for (const r of expired) {
    try { await fs.unlink(r.attachment_path!); } catch { /* قد يكون محذوفًا */ }
    await db.updateTable("customer_requests").set({ attachment_path: null, attachment_mime: null }).where("id", "=", r.id).execute();
  }
  report.attachmentsPurged = expired.length;

  // إخفاء هوية البيانات القديمة إن فُعّل
  const privacy = await getSetting("privacy");
  if (privacy.anonymizeAfterDays > 0) {
    const res = await db.updateTable("bookings")
      .set({ customer_name: "—", customer_phone: "—", patient_age: null, national_id_enc: null, national_id_hash: null, case_note_enc: null, anonymized_at: new Date() })
      .where("anonymized_at", "is", null)
      .where("slot_end", "<", sql<Date>`now() - make_interval(days => ${privacy.anonymizeAfterDays})`)
      .where("status", "in", ["completed", "cancelled", "no_show"])
      .executeTakeFirst();
    report.anonymized = Number(res.numUpdatedRows);
    await db.updateTable("bookings").set({ patient_id: null }).where("anonymized_at", "is not", null).where("patient_id", "is not", null).execute();
    await sql`DELETE FROM patients p WHERE NOT EXISTS (SELECT 1 FROM bookings b WHERE b.patient_id = p.id)`.execute(db);
  }
  // ملخص المواقيت الأسبوعي (الأسبوع الحالي والقادم) وإشعار المنسق
  report.scheduleNotices = await ensureWeeklyNotices();
  await cleanupRateLimits();
  await db.deleteFrom("sessions").where("expires_at", "<", new Date()).execute();
  return report;
}
