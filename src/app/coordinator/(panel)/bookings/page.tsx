import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { PatientTags } from "@/components/PatientTags";
import { patientSummaries } from "@/lib/patients/summary";
import { getSetting } from "@/lib/settings";
import { queryBookings, type BookingFilters } from "@/lib/coordinator/bookings-query";
import { BOOKING_STATUS_AR, PAYMENT_STATUS_AR } from "@/lib/booking/statuses";
import { formatDayShortAr, formatTimeAr, riyadhDay } from "@/lib/time";
import { maskPhone } from "@/lib/validation";

export default async function Bookings({ searchParams }: { searchParams: Promise<BookingFilters> }) {
  const user = await requireUser("bookings.view");
  const f = await searchParams;
  const { rows, from, to } = await queryBookings(f);
  const [map, schedule] = await Promise.all([patientSummaries(rows.map((r) => r.patient_id ?? "")), getSetting("schedule")]);
  const labels = Object.fromEntries(schedule.periods.map((p) => [p.key, p.label]));
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();
  const date = f.date || riyadhDay();
  return (
    <>
      <div className="spread">
        <h1>الحجوزات</h1>
        <div className="row no-print">
          {(["day", "week", "month"] as const).map((v) => (
            <Link key={v} className={`btn btn-sm ${f.view === v ? "" : "btn-secondary"}`} href={`/coordinator/bookings?view=${v}&date=${date}`}>
              {v === "day" ? "يومي" : v === "week" ? "أسبوعي" : "شهري"}
            </Link>
          ))}
        </div>
      </div>
      <form className="card filters no-print" method="get">
        <div className="field"><label htmlFor="q">بحث</label><input id="q" name="q" type="search" defaultValue={f.q} placeholder="الاسم أو الجوال أو رقم الحجز أو الهوية" /></div>
        {f.view ? (
          <div className="field"><label htmlFor="date">التاريخ</label><input id="date" name="date" type="date" defaultValue={date} /><input type="hidden" name="view" value={f.view} /></div>
        ) : (<>
          <div className="field"><label htmlFor="from">من</label><input id="from" name="from" type="date" defaultValue={f.from} /></div>
          <div className="field"><label htmlFor="to">إلى</label><input id="to" name="to" type="date" defaultValue={f.to} /></div>
        </>)}
        <div className="field"><label htmlFor="status">حالة الحجز</label>
          <select id="status" name="status" defaultValue={f.status ?? ""}><option value="">الكل</option>
            {Object.entries(BOOKING_STATUS_AR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="field"><label htmlFor="payment">حالة الدفع</label>
          <select id="payment" name="payment" defaultValue={f.payment ?? ""}><option value="">الكل</option>
            {Object.entries(PAYMENT_STATUS_AR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="field"><label className="checkbox"><input type="checkbox" name="review" value="1" defaultChecked={f.review === "1"} /> يحتاج مراجعة فقط</label></div>
        <button className="btn">تطبيق</button>
      </form>
      <div className="spread" style={{ marginBottom: 10 }}>
        <p className="muted small" style={{ margin: 0 }}>{rows.length} نتيجة{from && ` · من ${formatDayShortAr(from)}`}{to && ` إلى ${formatDayShortAr(to)}`}</p>
        <div className="row no-print">
          {user.permissions.has("bookings.export") && <a className="btn btn-secondary btn-sm" href={`/api/admin/export/bookings?${qs}`}>تصدير CSV (جوال وهوية مُقنّعة)</a>}
          {user.permissions.has("bookings.export") && <a className="btn btn-secondary btn-sm" href={`/api/admin/export/bookings?${qs}&fullPhone=1`}>تصدير CSV بالبيانات كاملة</a>}
          {f.view === "day" && <Link className="btn btn-secondary btn-sm" href={`/coordinator/print/day?date=${date}`}>طباعة جدول اليوم</Link>}
        </div>
      </div>
      <div className="table-wrap">
        <table className="data">
          <thead><tr><th>التاريخ</th><th>الوقت</th><th>رقم الحجز</th><th>الاسم</th><th>الجوال</th><th>الحجز</th><th>الدفع</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="muted">لا توجد نتائج.</td></tr>}
            {rows.map((b) => (
              <tr key={b.id}>
                <td>{formatDayShortAr(b.day)}</td>
                <td>{formatTimeAr(b.slot_start)}</td>
                <td><Link href={`/coordinator/bookings/${b.id}`} dir="ltr">{b.reference}</Link>{b.needs_review && <> <span className="badge badge-warning">مراجعة</span></>}</td>
                <td>{b.customer_name}<div><PatientTags s={b.patient_id ? map.get(b.patient_id) : undefined} periodLabels={labels} /></div></td>
                <td dir="ltr">{maskPhone(b.customer_phone)}</td>
                <td><span className={`badge ${b.status === "confirmed" || b.status === "completed" ? "badge-success" : b.status === "cancelled" ? "badge-danger" : "badge-info"}`}>{BOOKING_STATUS_AR[b.status]}</span></td>
                <td>{PAYMENT_STATUS_AR[b.payment_status]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
