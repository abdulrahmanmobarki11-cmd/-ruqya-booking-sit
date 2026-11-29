import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { BOOKING_STATUS_AR, MANUAL_TRANSITIONS, PAYMENT_STATUS_AR } from "@/lib/booking/statuses";
import { getSetting } from "@/lib/settings";
import { bookingVars, renderTemplate, waLink } from "@/lib/notifications/templates";
import { formatDateTimeAr, formatDayAr, formatSar, formatTimeAr, formatWhenAr } from "@/lib/time";
import { ManualPaymentControls } from "@/components/ManualPaymentControls";
import { ManualResultNotice } from "@/components/ManualResultNotice";
import { Notice } from "@/components/Notice";
import { decrypt } from "@/lib/crypto";
import { PatientTags } from "@/components/PatientTags";
import { LangBadge } from "@/components/LangBadge";
import { patientSummaries } from "@/lib/patients/summary";
import { groupBookingsOf, MANUAL_PROVIDER } from "@/lib/booking/service";
import { ReceiptPanel, RECEIPT_NOTICE } from "@/components/ReceiptPanel";
import { CaseNote } from "@/components/CaseNote";
import { stageLabel, stageOf } from "@/lib/booking/payment-stage";
import { buildBookingMessage } from "@/lib/notifications/notify";
import { reopenClosureAction } from "../../calendar/actions";
import { anonymizeAction, changeStatusAction, resendConfirmationAction, resolveReviewAction } from "../actions";
import { createRequestAction } from "../../requests/actions";

const NOTIF_AR = { sent: "أُرسلت", failed: "فشلت", pending_setup: "تنتظر الإعداد" } as const;

export default async function BookingDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string; result?: string; sent?: string; notice?: string; receipt?: string }> }) {
  const user = await requireUser("bookings.view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const b = await db.selectFrom("bookings").selectAll().where("id", "=", id).executeTakeFirst();
  if (!b) notFound();
  const [events, payments, notifs, requests, content, contact, templates] = await Promise.all([
    db.selectFrom("booking_events").selectAll().where("booking_id", "=", id).orderBy("created_at", "desc").execute(),
    db.selectFrom("payments").selectAll().where("booking_id", "=", id).orderBy("created_at", "desc").execute(),
    db.selectFrom("notifications").selectAll().where("booking_id", "=", id).orderBy("created_at", "desc").execute(),
    db.selectFrom("customer_requests").selectAll().where("booking_id", "=", id).orderBy("created_at", "desc").execute(),
    getSetting("content"), getSetting("contact"), getSetting("templates"),
  ]);
  const privacy = await getSetting("privacy");
  const schedCfg = await getSetting("schedule");
  const pSummary = b.patient_id ? (await patientSummaries([b.patient_id])).get(b.patient_id) : undefined;
  const sp = await searchParams;
  const manualPending = b.status === "pending_payment" && payments.some((p) => p.provider === MANUAL_PROVIDER);
  const members = await groupBookingsOf(b);
  const paymentRequest = manualPending ? await buildBookingMessage(members[0], "payment_request") : null;
  const bank = await getSetting("bank");
  const receiptNotice = sp.receipt ? RECEIPT_NOTICE[sp.receipt] : null;
  let nationalId: string | null = null;
  if (b.national_id_enc) { try { nationalId = decrypt(b.national_id_enc); } catch { nationalId = "تعذر فك التشفير"; } }
  const slotClosure = b.status === "cancelled" ? await db.selectFrom("closures").select(["id"]).where("kind", "=", "slot")
    .where("slot_start", "=", b.slot_start).executeTakeFirst() : undefined;
  const vars = bookingVars(b, content.serviceName, contact.coordinatorWhatsapp || contact.displayPhone);
  const confirmText = renderTemplate(templates.confirmation, vars);
  const transitions = MANUAL_TRANSITIONS[b.status];
  const canManage = user.permissions.has("bookings.manage");

  return (
    <>
      <p className="no-print"><Link href="/coordinator/bookings">← الحجوزات</Link></p>
      <h1>حجز <span dir="ltr">{b.reference}</span></h1>
      <ManualResultNotice done={sp.done} result={sp.result} sent={sp.sent} />
      <Notice code={sp.notice} />
      {receiptNotice && <div className={`alert ${receiptNotice[0]}`} role="status">{receiptNotice[1]}</div>}
      {members.length > 1 && (
        <section className="card">
          <h2>ضمن طلب لعدة مرضى ({members.length})</h2>
          <p className="small muted">رقم جوال واحد وتحويل واحد؛ «تم الدفع» و«لم يدفع» يشملان كل مواعيد الطلب.</p>
          <ol>
            {members.map((m) => (
              <li key={m.id}>{formatTimeAr(m.slot_start)} — {m.id === b.id ? <strong>{m.customer_name}</strong> : <Link href={`/coordinator/bookings/${m.id}`}>{m.customer_name}</Link>} <span className="small muted">({BOOKING_STATUS_AR[m.status]})</span></li>
            ))}
          </ol>
        </section>
      )}
      {manualPending && (
        <section className="card" style={{ borderColor: "var(--warning)" }}>
          <h2>بانتظار الدفع (تحويل بنكي)</h2>
          {b.payment_due_at && <p className="small">آخر موعد للسداد: <strong>{formatWhenAr(b.payment_due_at)}</strong>{b.payment_due_at < new Date() && <span className="badge badge-danger"> انتهت المهلة</span>}</p>}
          <p className="small" style={{ margin: "0 0 8px" }}><span className="badge">{stageLabel(stageOf(members[0]), "ar")}</span></p>
          <ReceiptPanel bookingId={b.id} userId={user.id} back="booking" />
          <div style={{ marginTop: 12 }}>
            <ManualPaymentControls bookingId={b.id} reference={members[0].reference} paymentRequestUrl={paymentRequest?.waUrl ?? null} back="booking"
              count={members.filter((m) => m.status === "pending_payment").length} qrDataUrl={bank.qrDataUrl || null}
              hasPendingReceipt={stageOf(members[0]) === "receipt_submitted"} />
          </div>
        </section>
      )}
      {slotClosure && (
        <div className="alert alert-info">
          موعد هذا الحجز الملغى مُغلق حاليًا ولا يظهر للعملاء.
          <ActionForm action={reopenClosureAction}><input type="hidden" name="id" value={slotClosure.id} /><input type="hidden" name="back" value={`/coordinator/bookings/${b.id}`} /><SubmitButton className="btn btn-sm">فتح الموعد للحجز</SubmitButton></ActionForm>
        </div>
      )}
      {b.is_demo && <div className="alert alert-info">هذا حجز تجريبي (بيانات وهمية).</div>}
      {b.needs_review && (
        <div className="alert alert-warning">
          <strong>يحتاج مراجعة:</strong> {b.review_note}
          {canManage && (
            <ActionForm action={resolveReviewAction} className="row" >
              <input type="hidden" name="id" value={b.id} />
              <input type="text" name="note" placeholder="ما الإجراء الذي اتُّخذ؟" style={{ flex: 1, minWidth: 200 }} required />
              <SubmitButton className="btn btn-sm">إغلاق التنبيه</SubmitButton>
            </ActionForm>
          )}
        </div>
      )}
      <div className="grid-2">
        <section className="card">
          <h2>البيانات</h2>
          <table className="summary"><tbody>
            <tr><th>الاسم</th><td>{b.customer_name}</td></tr>
            <tr><th>الجوال (واتساب)</th><td dir="ltr" style={{ textAlign: "end" }}>{b.customer_phone}</td></tr>
            <tr><th>ملف المريض</th><td>{b.patient_id ? <><Link href={`/coordinator/patients/${b.patient_id}`}>فتح الملف</Link> <PatientTags s={pSummary} periodLabels={Object.fromEntries(schedCfg.periods.map((p) => [p.key, p.label]))} /></> : "—"}</td></tr>
            <tr><th>العمر</th><td>{b.patient_age ?? "—"}</td></tr>
            <tr><th>لغة العميل</th><td>{b.lang === "en" ? <><LangBadge lang="en" /> رسائله تُرسل بالإنجليزية</> : "العربية"}</td></tr>
            <tr><th>الهوية / الإقامة</th><td dir="ltr" style={{ textAlign: "end" }}>{nationalId ?? "—"}</td></tr>
            <tr><th>التاريخ</th><td>{formatDayAr(b.day)}</td></tr>
            <tr><th>الوقت</th><td>{formatTimeAr(b.slot_start)} – {formatTimeAr(b.slot_end)}</td></tr>
            <tr><th>المبلغ</th><td>{formatSar(b.price_halalas)}{b.discount_halalas > 0 && <span className="small muted"> (خصم {b.discount_halalas / 100} ريال)</span>}</td></tr>
            <tr><th>حالة الحجز</th><td>{BOOKING_STATUS_AR[b.status]}</td></tr>
            <tr><th>حالة الدفع</th><td>{PAYMENT_STATUS_AR[b.payment_status]}</td></tr>
            <tr><th>وافق على السياسة</th><td>الإصدار {b.terms_version} — {formatDateTimeAr(b.consent_at)}</td></tr>
          </tbody></table>
          {canManage && <CaseNote booking={b} />}
          {b.customer_phone !== "—" && (
            <div className="row" style={{ marginTop: 12 }}>
              <a className="btn btn-wa btn-sm" target="_blank" rel="noopener noreferrer" href={waLink(b.customer_phone, confirmText)}>إرسال يدوي للتأكيد عبر واتساب</a>
              {user.permissions.has("messages.manage") && b.status === "confirmed" && (
                <ActionForm action={resendConfirmationAction}><input type="hidden" name="id" value={b.id} /><SubmitButton className="btn btn-secondary btn-sm">إعادة إرسال آلي</SubmitButton></ActionForm>
              )}
            </div>
          )}
        </section>

        {canManage && transitions.length > 0 && (
          <section className="card">
            <h2>تغيير الحالة</h2>
            <ActionForm action={changeStatusAction}>
              <input type="hidden" name="id" value={b.id} />
              <div className="field"><label htmlFor="to">الحالة الجديدة</label>
                <select id="to" name="to">{transitions.map((t) => <option key={t} value={t}>{BOOKING_STATUS_AR[t]}</option>)}</select></div>
              <div className="field"><label htmlFor="note">ملاحظة / سبب (إلزامي عند الإلغاء)</label><input id="note" name="note" type="text" maxLength={500} /></div>
              <label className="checkbox small" style={{ marginBottom: 10 }}><input type="checkbox" name="reopenSlot" value="1" defaultChecked /> عند الإلغاء: فتح الموعد مباشرة ليظهر متاحًا للعملاء</label>
              <SubmitButton confirm="تأكيد تغيير حالة الحجز؟">حفظ</SubmitButton>
            </ActionForm>
            <p className="small muted">إن ألغيت المربع يبقى الموعد مغلقًا، وتفتحه لاحقًا بزر «فتح الموعد للحجز». الإلغاء لا يُنفذ استردادًا تلقائيًا.</p>
          </section>
        )}

        {user.permissions.has("requests.manage") && (
          <section className="card">
            <h2>تسجيل طلب من العميل</h2>
            <ActionForm action={createRequestAction}>
              <input type="hidden" name="bookingId" value={b.id} />
              <div className="field"><label htmlFor="type">نوع الطلب</label>
                <select id="type" name="type"><option value="reschedule">تأجيل / إعادة جدولة</option><option value="refund">استرداد</option></select></div>
              <div className="field"><label htmlFor="receivedAt">وقت استلام الطلب</label><input id="receivedAt" name="receivedAt" type="datetime-local" required /></div>
              <div className="field"><label className="checkbox"><input type="checkbox" name="confirmationSeen" value="1" /> اطّلعت على صورة رسالة التأكيد</label></div>
              {privacy.storeRequestAttachments && <div className="field"><label htmlFor="attachment">صورة رسالة التأكيد (اختياري، تُحذف بعد {privacy.attachmentRetentionDays} يومًا)</label><input id="attachment" name="attachment" type="file" accept="image/png,image/jpeg,image/webp" /></div>}
              <div className="field"><label htmlFor="customerNote">ملخص الطلب (دون معلومات صحية)</label><input id="customerNote" name="customerNote" type="text" maxLength={300} /></div>
              <SubmitButton>تسجيل الطلب</SubmitButton>
            </ActionForm>
          </section>
        )}
      </div>

      <section className="card">
        <h2>المدفوعات</h2>
        {payments.length === 0 ? <p className="muted">لا توجد عمليات دفع.</p> : (
          <div className="table-wrap"><table className="data"><thead><tr><th>المزوّد</th><th>المرجع</th><th>المبلغ</th><th>المسترد</th><th>الحالة</th><th>الوسيلة</th></tr></thead><tbody>
            {payments.map((p) => <tr key={p.id}><td>{p.provider}</td><td dir="ltr">{p.provider_ref}</td><td>{formatSar(p.amount_halalas)}</td><td>{formatSar(p.refunded_halalas)}</td><td>{PAYMENT_STATUS_AR[p.status]}</td><td>{p.method ?? "—"}</td></tr>)}
          </tbody></table></div>
        )}
        {user.permissions.has("payments.view") && <p className="small" style={{ marginTop: 8 }}><Link href={`/coordinator/payments?q=${b.reference}`}>إدارة الدفع والاسترداد</Link></p>}
      </section>

      {requests.length > 0 && (
        <section className="card">
          <h2>الطلبات</h2>
          <ul>{requests.map((r) => <li key={r.id}><Link href="/coordinator/requests">{r.type === "refund" ? "استرداد" : "تأجيل"} — {r.status === "pending" ? "بانتظار القرار" : r.status === "approved" ? "مقبول" : "مرفوض"}</Link> ({formatDateTimeAr(r.received_at)})</li>)}</ul>
        </section>
      )}

      <section className="card">
        <h2>الرسائل</h2>
        {notifs.length === 0 ? <p className="muted">لا توجد رسائل مسجلة.</p> : (
          <ul>{notifs.map((n) => <li key={n.id}>{n.kind === "confirmation" ? "تأكيد" : n.kind === "reminder" ? "تذكير" : "يدوية"} — <span className={`badge ${n.status === "sent" ? "badge-success" : n.status === "failed" ? "badge-danger" : "badge-warning"}`}>{NOTIF_AR[n.status]}</span> {formatDateTimeAr(n.created_at)}{n.error && <span className="small muted"> ({n.error})</span>}</li>)}</ul>
        )}
      </section>

      <section className="card">
        <h2>سجل الأحداث</h2>
        <ul className="timeline">
          {events.map((e) => (
            <li key={e.id}>
              <div className="small muted">{formatDateTimeAr(e.created_at)} · {e.actor_type === "user" ? e.actor_name : e.actor_type === "provider" ? `بوابة الدفع (${e.actor_name})` : e.actor_type === "customer" ? "العميل" : "النظام"}</div>
              <div>{e.type}{e.from_status && e.to_status ? `: ${BOOKING_STATUS_AR[e.from_status as keyof typeof BOOKING_STATUS_AR] ?? e.from_status} ← ${BOOKING_STATUS_AR[e.to_status as keyof typeof BOOKING_STATUS_AR] ?? e.to_status}` : e.to_status ? `: ${BOOKING_STATUS_AR[e.to_status as keyof typeof BOOKING_STATUS_AR]}` : ""}</div>
              {e.note && <div className="small">{e.note}</div>}
            </li>
          ))}
        </ul>
      </section>

      {user.permissions.has("privacy.manage") && !b.anonymized_at && (
        <details className="card">
          <summary>الخصوصية: تصدير أو حذف بيانات هذا العميل</summary>
          <p className="small">التصدير يُنزّل ملف JSON بكل حجوزات هذا الرقم. الحذف يزيل الاسم والجوال ويُبقي السجلات المالية اللازمة نظامًا.</p>
          <a className="btn btn-secondary btn-sm" href={`/api/admin/export/customer?booking=${b.id}`}>تصدير بيانات العميل</a>
          <ActionForm action={anonymizeAction} className="row" >
            <input type="hidden" name="id" value={b.id} />
            <input type="text" name="confirm" placeholder="اكتب: حذف" style={{ maxWidth: 160 }} />
            <SubmitButton className="btn btn-danger btn-sm" confirm="حذف البيانات الشخصية لهذا الحجز نهائيًا؟">حذف البيانات الشخصية</SubmitButton>
          </ActionForm>
        </details>
      )}
    </>
  );
}
