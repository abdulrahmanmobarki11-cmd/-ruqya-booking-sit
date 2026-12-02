import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Notice } from "@/components/Notice";
import { SlotPicker } from "@/components/SlotPicker";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { getCalendar } from "@/lib/booking/availability";
import { BOOKING_STATUS_AR } from "@/lib/booking/statuses";
import { formatDateTimeAr, formatDayShortAr, formatTimeAr } from "@/lib/time";
import { decideRequestAction } from "./actions";

const TIMING = { on_time: ["قبل الموعد بـ 24 ساعة أو أكثر", "badge-success"], late: ["قبل الموعد بأقل من 24 ساعة — يحتاج قرارًا", "badge-warning"], after_appointment: ["بعد الموعد / عدم حضور — يحتاج قرارًا", "badge-danger"] } as const;

export default async function Requests({ searchParams }: { searchParams: Promise<{ all?: string; notice?: string }> }) {
  await requireUser("requests.manage");
  const sp = await searchParams;
  const all = sp.all === "1";
  let q = db.selectFrom("customer_requests").innerJoin("bookings", "bookings.id", "customer_requests.booking_id")
    .select(["customer_requests.id", "customer_requests.type", "customer_requests.timing", "customer_requests.received_at", "customer_requests.status",
      "customer_requests.customer_note", "customer_requests.confirmation_seen", "customer_requests.attachment_path", "customer_requests.decision_note",
      "customer_requests.decided_by_name", "customer_requests.decided_at", "customer_requests.exception_granted",
      "bookings.id as bid", "bookings.reference", "bookings.customer_name", "bookings.day", "bookings.slot_start", "bookings.status as bstatus"])
    .orderBy("customer_requests.received_at", "desc").limit(200);
  if (!all) q = q.where("customer_requests.status", "=", "pending");
  const rows = await q.execute();
  const { days } = await getCalendar();
  const openDays = days.filter((d) => d.state === "open");

  return (
    <>
      <div className="spread"><h1>طلبات التأجيل والاسترداد</h1>
        <Link className="btn btn-secondary btn-sm" href={all ? "/coordinator/requests" : "/coordinator/requests?all=1"}>{all ? "المعلقة فقط" : "عرض الكل"}</Link></div>
      <Notice code={sp.notice} />
      <p className="muted small">تُسجَّل الطلبات الواردة عبر واتساب من صفحة الحجز («تسجيل طلب من العميل»). يُحسب توقيت الطلب تلقائيًا من وقت استلامه.</p>
      {rows.length === 0 && <div className="card muted">لا توجد طلبات {all ? "" : "معلقة"}.</div>}
      {rows.map((r) => (
        <section className="card" key={r.id}>
          <div className="spread">
            <h2 style={{ margin: 0 }}>{r.type === "refund" ? "طلب استرداد" : "طلب تأجيل"} — <Link href={`/coordinator/bookings/${r.bid}`} dir="ltr">{r.reference}</Link></h2>
            <span className={`badge ${TIMING[r.timing][1]}`}>{TIMING[r.timing][0]}</span>
          </div>
          <p className="small" style={{ marginTop: 8 }}>
            {r.customer_name} · الموعد: {formatDayShortAr(r.day)} {formatTimeAr(r.slot_start)} · حالة الحجز: {BOOKING_STATUS_AR[r.bstatus]}<br />
            استُلم: {formatDateTimeAr(r.received_at)} · صورة التأكيد: {r.confirmation_seen ? "اطُّلع عليها" : "لم تُرفق"}
            {r.attachment_path && <> · <a href={`/api/admin/attachments/${r.id}`} target="_blank" rel="noopener noreferrer">عرض المرفق</a></>}
            {r.customer_note && <><br />الملخص: {r.customer_note}</>}
          </p>
          {r.status !== "pending" ? (
            <p className="small"><strong>{r.status === "approved" ? "مقبول" : "مرفوض"}</strong>{r.exception_granted && " (استثناء)"} — {r.decided_by_name} — {r.decided_at && formatDateTimeAr(r.decided_at)}<br />{r.decision_note}</p>
          ) : (
            <ActionForm action={decideRequestAction}>
              <input type="hidden" name="id" value={r.id} />
              {r.timing !== "on_time" && <div className="alert alert-warning small">الطلب وصل {r.timing === "late" ? "قبل الموعد بأقل من 24 ساعة" : "بعد الموعد"}، فلا يحق للعميل المطالبة بالمبلغ حسب السياسة. أي قبول يُسجَّل استثناءً بقرار الشيخ أو المنسق.</div>}
              {r.type === "reschedule" && <label className="checkbox small" style={{ marginBottom: 8 }}><input type="checkbox" name="reopenOldSlot" value="1" defaultChecked /> فتح الموعد السابق مباشرة ليظهر متاحًا للعملاء (إن ألغيته تفتحه لاحقًا من التقويم)</label>}
              {r.type === "reschedule" && <SlotPicker idPrefix={r.id} days={openDays.map((d) => ({ day: d.day, label: `${formatDayShortAr(d.day)} (${d.available} متاح)` }))} />}
              <div className="field"><label htmlFor={`n-${r.id}`}>ملاحظة القرار</label><input id={`n-${r.id}`} name="note" type="text" maxLength={500} required /></div>
              <div className="row">
                <button className="btn" name="decision" value="approve">قبول</button>
                <button className="btn btn-secondary" name="decision" value="reject">رفض</button>
              </div>
            </ActionForm>
          )}
        </section>
      ))}
    </>
  );
}
