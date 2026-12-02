import Link from "next/link";
import { sql } from "kysely";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { PAYMENT_STATUS_AR } from "@/lib/booking/statuses";
import { formatDayShortAr, formatTimeAr, formatWhenAr, isValidDay } from "@/lib/time";

const REASON: Record<string, string> = {
  unpaid_deadline: "عدم السداد في الوقت المحدد", admin: "إلغاء من المنسق", refunded: "استرداد المبلغ",
  hold_expired: "انتهت مهلة الدفع الإلكتروني", payment_failed: "فشل الدفع الإلكتروني", payment_init_failed: "تعذر الاتصال ببوابة الدفع",
};

/** كل المواعيد الملغاة لأي سبب، محفوظة برقم الحجز. */
export default async function Cancelled({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; q?: string }> }) {
  await requireUser("bookings.view");
  const sp = await searchParams;
  let q = db.selectFrom("bookings")
    .select(["id", "reference", "customer_name", "customer_phone", "day", "slot_start", "cancel_reason", "cancelled_at", "updated_at", "payment_status"])
    .select((eb) => sql<string | null>`(SELECT actor_name FROM booking_events e WHERE e.booking_id = ${eb.ref("bookings.id")} AND e.to_status = 'cancelled' ORDER BY e.created_at DESC LIMIT 1)`.as("by"))
    .select((eb) => sql<string | null>`(SELECT note FROM booking_events e WHERE e.booking_id = ${eb.ref("bookings.id")} AND e.to_status = 'cancelled' ORDER BY e.created_at DESC LIMIT 1)`.as("note"))
    .where("status", "=", "cancelled").orderBy("cancelled_at", "desc").limit(300);
  if (sp.from && isValidDay(sp.from)) q = q.where("day", ">=", sp.from);
  if (sp.to && isValidDay(sp.to)) q = q.where("day", "<=", sp.to);
  if (sp.q?.trim()) { const t = sp.q.trim().replace(/[%_]/g, ""); q = q.where((eb) => eb.or([eb("reference", "ilike", `%${t}%`), eb("customer_name", "ilike", `%${t}%`)])); }
  const rows = await q.execute();

  return (
    <>
      <h1>الحجوزات الملغاة</h1>
      <p className="muted small">كل موعد أُلغي لأي سبب يبقى محفوظًا هنا برقم حجزه وسبب إلغائه ومن ألغاه.</p>
      <form className="card filters" method="get">
        <div className="field"><label htmlFor="q">رقم الحجز أو الاسم</label><input id="q" name="q" type="search" defaultValue={sp.q} /></div>
        <div className="field"><label htmlFor="from">موعد من</label><input id="from" type="date" name="from" defaultValue={sp.from} /></div>
        <div className="field"><label htmlFor="to">إلى</label><input id="to" type="date" name="to" defaultValue={sp.to} /></div>
        <button className="btn">بحث</button>
      </form>
      <div className="table-wrap"><table className="data">
        <thead><tr><th>رقم الحجز</th><th>المريض</th><th>الموعد الملغى</th><th>السبب</th><th>أُلغي في</th><th>بواسطة</th><th>الدفع</th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={7} className="muted">لا توجد حجوزات ملغاة.</td></tr>}
          {rows.map((r) => (
            <tr key={r.id}>
              <td><Link href={`/coordinator/bookings/${r.id}`} dir="ltr">{r.reference}</Link></td>
              <td>{r.customer_name}</td>
              <td>{formatDayShortAr(r.day)} — {formatTimeAr(r.slot_start)}</td>
              <td className="wrap">{REASON[r.cancel_reason ?? ""] ?? r.cancel_reason ?? "—"}{r.cancel_reason === "admin" && r.note ? `: ${r.note}` : ""}</td>
              <td>{formatWhenAr(r.cancelled_at ?? r.updated_at)}</td>
              <td>{r.by ?? "النظام"}</td>
              <td>{PAYMENT_STATUS_AR[r.payment_status]}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </>
  );
}
