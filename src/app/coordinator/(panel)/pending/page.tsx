import Link from "next/link";
import { ManualPaymentControls } from "@/components/ManualPaymentControls";
import { ManualResultNotice } from "@/components/ManualResultNotice";
import { PatientTags } from "@/components/PatientTags";
import { LangBadge } from "@/components/LangBadge";
import { patientSummaries } from "@/lib/patients/summary";
import { getSetting } from "@/lib/settings";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { MANUAL_PROVIDER } from "@/lib/booking/service";
import { buildBookingMessage } from "@/lib/notifications/notify";
import { formatDayAr, formatSar, formatTimeAr, formatWhenAr } from "@/lib/time";

function remaining(due: Date | null) {
  if (!due) return { text: "—", overdue: false };
  const ms = due.getTime() - Date.now();
  if (ms <= 0) return { text: `انتهت المهلة منذ ${Math.ceil(-ms / 3600_000)} ساعة تقريبًا`, overdue: true };
  const h = Math.floor(ms / 3600_000), m = Math.floor((ms % 3600_000) / 60000);
  return { text: `متبقٍ ${h} ساعة و${m} دقيقة`, overdue: false };
}

export default async function Pending({ searchParams }: { searchParams: Promise<{ done?: string; result?: string; sent?: string }> }) {
  await requireUser("payments.view");
  const sp = await searchParams;
  const rows = await db.selectFrom("bookings").innerJoin("payments", "payments.booking_id", "bookings.id").selectAll("bookings")
    .where("bookings.status", "=", "pending_payment").where("payments.provider", "=", MANUAL_PROVIDER)
    .orderBy("bookings.payment_due_at", "asc").execute();
  const msgs = await Promise.all(rows.map((b) => buildBookingMessage(b, "payment_request")));
  const [map, schedule] = await Promise.all([patientSummaries(rows.map((r) => r.patient_id ?? "")), getSetting("schedule")]);
  const labels = Object.fromEntries(schedule.periods.map((p) => [p.key, p.label]));

  return (
    <>
      <h1>بانتظار الدفع</h1>
      <ManualResultNotice done={sp.done} result={sp.result} sent={sp.sent} />
      <p className="muted small">
        طلبات حجز غير مؤكدة. تواصل مع العميل لطلب التحويل البنكي، ثم اضغط «تم الدفع» لتأكيد الموعد وإرسال رسالة التأكيد،
        أو «لم يدفع» لإلغائه وإتاحته لغيره.
      </p>
      {rows.length === 0 && <div className="card muted">لا توجد حجوزات بانتظار الدفع.</div>}
      {rows.map((b, i) => {
        const r = remaining(b.payment_due_at);
        return (
          <section className="card" key={b.id}>
            <div className="spread">
              <h2 style={{ margin: 0 }}>{b.customer_name} <PatientTags s={b.patient_id ? map.get(b.patient_id) : undefined} periodLabels={labels} /> <LangBadge lang={b.lang} /></h2>
              <span className={`badge ${r.overdue ? "badge-danger" : "badge-warning"}`}>{r.text}</span>
            </div>
            <table className="summary" style={{ marginTop: 8 }}><tbody>
              <tr><th>الموعد</th><td>{formatDayAr(b.day)} — {formatTimeAr(b.slot_start)}</td></tr>
              <tr><th>الجوال (واتساب)</th><td dir="ltr" style={{ textAlign: "end" }}>{b.customer_phone}</td></tr>
              <tr><th>العمر</th><td>{b.patient_age ?? "—"}</td></tr>
              <tr><th>رقم الحجز</th><td><Link href={`/coordinator/bookings/${b.id}`} dir="ltr">{b.reference}</Link></td></tr>
              <tr><th>المبلغ</th><td>{formatSar(b.price_halalas)}{b.discount_halalas > 0 && <span className="small muted"> (بعد خصم {b.discount_halalas / 100} ريال)</span>}</td></tr>
              <tr><th>آخر موعد للسداد</th><td>{b.payment_due_at ? formatWhenAr(b.payment_due_at) : "—"}</td></tr>
            </tbody></table>
            <div style={{ marginTop: 12 }}>
              <ManualPaymentControls bookingId={b.id} reference={b.reference} paymentRequestUrl={msgs[i].waUrl} />
            </div>
          </section>
        );
      })}
    </>
  );
}
