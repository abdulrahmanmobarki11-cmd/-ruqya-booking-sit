import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { BOOKING_STATUS_AR } from "@/lib/booking/statuses";
import { getSetting } from "@/lib/settings";
import { formatDayAr, formatTimeAr, isValidDay, riyadhDay } from "@/lib/time";
import { PrintButton } from "@/components/PrintButton";

export default async function PrintDay({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  await requireUser("bookings.view");
  const sp = await searchParams;
  const day = sp.date && isValidDay(sp.date) ? sp.date : riyadhDay();
  const [rows, cfg] = await Promise.all([
    db.selectFrom("bookings").select(["reference", "customer_name", "customer_phone", "patient_age", "slot_start", "period_key", "status"])
      .where("day", "=", day).where("status", "in", ["confirmed", "reschedule_requested", "refund_requested", "completed", "no_show"]).orderBy("slot_start").execute(),
    getSetting("schedule"),
  ]);
  const label = (k: string) => (k === "ramadan" ? cfg.ramadan.label : cfg.periods.find((p) => p.key === k)?.label ?? k);
  return (
    <>
      <div className="no-print row" style={{ marginBottom: 12 }}><PrintButton /></div>
      <h1>جدول يوم {formatDayAr(day)}</h1>
      <p>عدد الحالات: {rows.length}</p>
      <table className="data" style={{ fontSize: "12pt" }}>
        <thead><tr><th>#</th><th>الوقت</th><th>الفترة</th><th>المريض</th><th>العمر</th><th>الجوال</th><th>رقم الحجز</th><th>الحالة</th><th>حضر</th></tr></thead>
        <tbody>{rows.map((b, i) => (
          <tr key={b.reference}><td>{i + 1}</td><td>{formatTimeAr(b.slot_start)}</td><td>{label(b.period_key)}</td><td>{b.customer_name}</td><td>{b.patient_age ?? ""}</td><td dir="ltr">{b.customer_phone}</td><td dir="ltr">{b.reference}</td><td>{BOOKING_STATUS_AR[b.status]}</td><td>☐</td></tr>
        ))}</tbody>
      </table>
      <p className="small muted" style={{ marginTop: 12 }}>يحتوي هذا الجدول بيانات شخصية — يُتلف بعد الاستخدام.</p>
    </>
  );
}
