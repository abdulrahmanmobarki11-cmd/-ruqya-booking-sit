import Link from "next/link";
import { ManualPaymentControls } from "@/components/ManualPaymentControls";
import { ManualResultNotice } from "@/components/ManualResultNotice";
import { PatientTags } from "@/components/PatientTags";
import { LangBadge } from "@/components/LangBadge";
import { ReceiptPanel, RECEIPT_NOTICE } from "@/components/ReceiptPanel";
import { patientSummaries } from "@/lib/patients/summary";
import { bankConfigured, getSetting } from "@/lib/settings";
import { db } from "@/lib/db";
import type { Booking } from "@/lib/db/schema";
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

export default async function Pending({ searchParams }: { searchParams: Promise<{ done?: string; result?: string; sent?: string; receipt?: string }> }) {
  await requireUser("payments.view");
  const sp = await searchParams;
  const rows = await db.selectFrom("bookings").innerJoin("payments", "payments.booking_id", "bookings.id").selectAll("bookings")
    .where("bookings.status", "=", "pending_payment").where("payments.provider", "=", MANUAL_PROVIDER)
    .orderBy("bookings.payment_due_at", "asc").orderBy("bookings.slot_start", "asc").execute();
  // طلب لعدة مرضى = بطاقة واحدة وتحويل واحد
  const groups = new Map<string, Booking[]>();
  for (const r of rows) {
    const k = r.group_id ?? r.id;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(r);
  }
  const list = [...groups.values()].map((g) => g.sort((a, b) => a.slot_start.getTime() - b.slot_start.getTime()));
  const msgs = await Promise.all(list.map((g) => buildBookingMessage(g[0], "payment_request")));
  const [map, schedule, bank] = await Promise.all([patientSummaries(rows.map((r) => r.patient_id ?? "")), getSetting("schedule"), getSetting("bank")]);
  const labels = Object.fromEntries(schedule.periods.map((p) => [p.key, p.label]));
  const notice = sp.receipt ? RECEIPT_NOTICE[sp.receipt] : null;

  return (
    <>
      <h1>بانتظار الدفع</h1>
      <ManualResultNotice done={sp.done} result={sp.result} sent={sp.sent} />
      {notice && <div className={`alert ${notice[0]}`} role="status">{notice[1]}</div>}
      {!bankConfigured(bank) && (
        <div className="alert alert-warning">لم يُضبط الحساب البنكي: لا تظهر بيانات التحويل للعميل. <Link href="/coordinator/schedule#bank">اضبطه الآن</Link>.</div>
      )}
      <p className="muted small">
        طلبات حجز غير مؤكدة. يرى العميل رسالة الدفع وباركود الحساب في صفحة طلبه ويرفع الإيصال هناك (أو يرسله عبر واتساب فترفعه أنت هنا).
        بعد التحقق من وصول المبلغ في كشف الحساب اضغط «تم الدفع» لتأكيد كل مواعيد الطلب، أو «لم يدفع» لإلغائها وإتاحتها لغيره.
      </p>
      {list.length === 0 && <div className="card muted">لا توجد حجوزات بانتظار الدفع.</div>}
      {list.map((g, i) => {
        const lead = g[0];
        const r = remaining(lead.payment_due_at);
        const total = g.reduce((a, b) => a + b.price_halalas, 0);
        return (
          <section className="card" key={lead.id} id={`b-${lead.id}`}>
            <div className="spread">
              <h2 style={{ margin: 0 }}>
                {g.length > 1 ? `طلب ${g.length} مرضى` : lead.customer_name}{" "}
                {g.length === 1 && <PatientTags s={lead.patient_id ? map.get(lead.patient_id) : undefined} periodLabels={labels} />} <LangBadge lang={lead.lang} />
              </h2>
              <span className={`badge ${r.overdue ? "badge-danger" : "badge-warning"}`}>{r.text}</span>
            </div>
            <table className="summary" style={{ marginTop: 8 }}><tbody>
              <tr><th>اليوم</th><td>{formatDayAr(lead.day)}</td></tr>
              {g.length > 1 ? (
                <tr><th>المرضى</th><td><ol style={{ margin: 0, paddingInlineStart: "1.2em" }}>
                  {g.map((b) => (
                    <li key={b.id}>
                      {formatTimeAr(b.slot_start)} — <Link href={`/coordinator/bookings/${b.id}`}>{b.customer_name}</Link> ({b.patient_age ?? "—"} سنة){" "}
                      <PatientTags s={b.patient_id ? map.get(b.patient_id) : undefined} periodLabels={labels} />
                    </li>
                  ))}
                </ol></td></tr>
              ) : (
                <>
                  <tr><th>الموعد</th><td>{formatTimeAr(lead.slot_start)}</td></tr>
                  <tr><th>العمر</th><td>{lead.patient_age ?? "—"}</td></tr>
                </>
              )}
              <tr><th>الجوال (واتساب)</th><td dir="ltr" style={{ textAlign: "end" }}>{lead.customer_phone}</td></tr>
              <tr><th>رقم الطلب</th><td><Link href={`/coordinator/bookings/${lead.id}`} dir="ltr">{lead.reference}</Link></td></tr>
              <tr><th>{g.length > 1 ? "المبلغ الإجمالي" : "المبلغ"}</th><td>{formatSar(total)}{g.some((b) => b.discount_halalas > 0) && <span className="small muted"> (يشمل خصمًا)</span>}</td></tr>
              <tr><th>آخر موعد للسداد</th><td>{lead.payment_due_at ? formatWhenAr(lead.payment_due_at) : "—"}</td></tr>
            </tbody></table>
            <div style={{ marginTop: 12 }}><ReceiptPanel bookingId={lead.id} /></div>
            <div style={{ marginTop: 12 }}>
              <ManualPaymentControls bookingId={lead.id} reference={lead.reference} paymentRequestUrl={msgs[i].waUrl} count={g.length} qrDataUrl={bank.qrDataUrl || null} />
            </div>
          </section>
        );
      })}
    </>
  );
}
