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
import { reuploadRequestLink } from "@/lib/booking/manual-payment";
import { stageLabel, stageOf, type CustomerStage } from "@/lib/booking/payment-stage";
import { buildBookingMessage } from "@/lib/notifications/notify";
import { formatDayAr, formatSar, formatTimeAr, formatWhenAr } from "@/lib/time";

function remaining(due: Date | null) {
  if (!due) return { text: "—", overdue: false };
  const ms = due.getTime() - Date.now();
  if (ms <= 0) return { text: `انتهت المهلة منذ ${Math.ceil(-ms / 3600_000)} ساعة تقريبًا`, overdue: true };
  const h = Math.floor(ms / 3600_000), m = Math.floor((ms % 3600_000) / 60000);
  return { text: `متبقٍ ${h} ساعة و${m} دقيقة`, overdue: false };
}

const SECTIONS: { stages: CustomerStage[]; title: string; empty: string; hint?: string }[] = [
  { stages: ["receipt_submitted"], title: "إيصالات التحويل بانتظار المراجعة", empty: "لا توجد إيصالات بانتظار المراجعة.",
    hint: "راجع الإيصال، وتحقق من وصول المبلغ في كشف الحساب، ثم «تأكيد وصول التحويل» أو «رفض الإيصال وطلب إعادة رفعه»." },
  { stages: ["receipt_rejected"], title: "إيصالات مرفوضة — بانتظار إعادة الرفع", empty: "لا يوجد." },
  { stages: ["awaiting_transfer", "awaiting_receipt"], title: "بانتظار التحويل أو رفع الإيصال", empty: "لا يوجد.",
    hint: "يرى العميل تعليمات التحويل في صفحة طلبه، ولا يُرسل الطلب للمراجعة إلا بعد إرفاق الإيصال." },
];

export default async function Pending({ searchParams }: { searchParams: Promise<{ done?: string; result?: string; sent?: string; receipt?: string; rejected?: string }> }) {
  const user = await requireUser("payments.view");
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
  const msgs = new Map(await Promise.all(list.map(async (g) => [g[0].id, (await buildBookingMessage(g[0], "payment_request")).waUrl] as const)));
  const reupload = new Map(await Promise.all(list.filter((g) => stageOf(g[0]) === "receipt_rejected").map(async (g) => [g[0].id, await reuploadRequestLink(g[0].id)] as const)));
  const [map, schedule, bank] = await Promise.all([patientSummaries(rows.map((r) => r.patient_id ?? "")), getSetting("schedule"), getSetting("bank")]);
  const labels = Object.fromEntries(schedule.periods.map((p) => [p.key, p.label]));
  const notice = sp.receipt ? RECEIPT_NOTICE[sp.receipt] : null;

  const card = async (g: Booking[]) => {
    const lead = g[0];
    const r = remaining(lead.payment_due_at);
    const total = g.reduce((a, b) => a + b.price_halalas, 0);
    const stage = stageOf(lead);
    return (
      <section className="card" key={lead.id} id={`b-${lead.id}`}>
        <div className="spread">
          <h3 style={{ margin: 0 }}>
            {g.length > 1 ? `طلب ${g.length} مرضى` : lead.customer_name}{" "}
            {g.length === 1 && <PatientTags s={lead.patient_id ? map.get(lead.patient_id) : undefined} periodLabels={labels} />} <LangBadge lang={lead.lang} />
          </h3>
          <span className={`badge ${r.overdue ? "badge-danger" : "badge-warning"}`}>{r.text}</span>
        </div>
        <p className="small" style={{ margin: "6px 0 0" }}><span className="badge">{stageLabel(stage, "ar")}</span></p>
        <table className="summary" style={{ marginTop: 8 }}><tbody>
          <tr><th>رقم الحجز</th><td><Link href={`/coordinator/bookings/${lead.id}`} dir="ltr">{lead.reference}</Link></td></tr>
          <tr><th>الموعد</th><td>{formatDayAr(lead.day)}{g.length === 1 && ` — ${formatTimeAr(lead.slot_start)}`}</td></tr>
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
            <tr><th>العمر</th><td>{lead.patient_age ?? "—"}</td></tr>
          )}
          <tr><th>الجوال (واتساب)</th><td dir="ltr" style={{ textAlign: "end" }}>{lead.customer_phone}</td></tr>
          <tr><th>{g.length > 1 ? "المبلغ الإجمالي" : "المبلغ"}</th><td>{formatSar(total)}{g.some((b) => b.discount_halalas > 0) && <span className="small muted"> (يشمل خصمًا)</span>}</td></tr>
          <tr><th>آخر موعد للسداد</th><td>{lead.payment_due_at ? formatWhenAr(lead.payment_due_at) : "—"}</td></tr>
        </tbody></table>
        {stage === "receipt_rejected" && (
          <div className="alert alert-info" style={{ marginTop: 12 }}>
            {sp.rejected === lead.id && <strong>رُفض الإيصال. </strong>}
            واتساب الآلي غير مربوط: أرسل للعميل رسالة طلب إيصال بديل يدويًا.
            {reupload.get(lead.id) && <a className="btn btn-wa btn-block" style={{ marginTop: 8 }} href={reupload.get(lead.id)!} target="_blank" rel="noopener noreferrer">رسالة طلب إيصال بديل عبر واتساب</a>}
          </div>
        )}
        <div style={{ marginTop: 12 }}><ReceiptPanel bookingId={lead.id} userId={user.id} /></div>
        <div style={{ marginTop: 12 }}>
          <ManualPaymentControls bookingId={lead.id} reference={lead.reference} paymentRequestUrl={msgs.get(lead.id) ?? null} count={g.length}
            qrDataUrl={bank.qrDataUrl || null} hasPendingReceipt={stage === "receipt_submitted"} />
        </div>
      </section>
    );
  };

  return (
    <>
      <h1>المدفوعات بانتظار المراجعة</h1>
      <ManualResultNotice done={sp.done} result={sp.result} sent={sp.sent} />
      {notice && <div className={`alert ${notice[0]}`} role="status">{notice[1]}</div>}
      {!bankConfigured(bank) && (
        <div className="alert alert-warning">لم يُضبط الحساب البنكي: لا تظهر تعليمات التحويل للعميل. <Link href="/coordinator/schedule#bank">اضبطه الآن</Link>.</div>
      )}
      {SECTIONS.map(async (sec) => {
        const items = list.filter((g) => sec.stages.includes(stageOf(g[0])));
        return (
          <section key={sec.title} aria-labelledby={`sec-${sec.stages[0]}`} style={{ marginBottom: 24 }}>
            <h2 id={`sec-${sec.stages[0]}`}>{sec.title} <span className="badge">{items.length}</span></h2>
            {sec.hint && <p className="small muted">{sec.hint}</p>}
            {items.length === 0 ? <div className="card muted">{sec.empty}</div> : await Promise.all(items.map(card))}
          </section>
        );
      })}
    </>
  );
}
