import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AutoRefresh } from "@/components/AutoRefresh";
import { db } from "@/lib/db";
import { getBookingForCustomer, groupBookingsOf, MANUAL_PROVIDER } from "@/lib/booking/service";
import { buildBookingMessage } from "@/lib/notifications/notify";
import { receiptsFor } from "@/lib/payments/receipts";
import { RECEIPT_ACCEPT } from "@/lib/payments/receipt-file";
import { REJECT_REASONS, stageLabel, stageOf } from "@/lib/booking/payment-stage";
import { renderTemplate } from "@/lib/notifications/templates";
import { riyadhDay } from "@/lib/time";

/** ترجمة سبب الرفض المحفوظ (بالعربية) لمن يتصفح بالإنجليزية. */
function rejectReasonEn(ar: string) {
  const hit = Object.values(REJECT_REASONS).find(([a]) => ar.startsWith(a));
  return hit ? hit[1] + ar.slice(hit[0].length) : ar;
}
import { waLink } from "@/lib/notifications/templates";
import { MapButton } from "@/components/MapButton";
import { contentFor } from "@/lib/i18n/content";
import { t, t as dict } from "@/lib/i18n/dict";
import { fmtDay, fmtSar, fmtTime, fmtWhen } from "@/lib/i18n/format";
import { getLang } from "@/lib/i18n/locale";
import { syncPayment } from "@/lib/payments/sync";
import { rateLimit } from "@/lib/ratelimit";
import { clientIp } from "@/lib/request";
import { getSetting } from "@/lib/settings";

export async function generateMetadata(): Promise<Metadata> {
  return { title: t(await getLang()).statusTitle, robots: { index: false } };
}
export const dynamic = "force-dynamic";

export default async function StatusPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const lang = await getLang();
  const d = dict(lang);
  const ref = sp.ref ?? "", t = sp.t ?? "";
  if (!(await rateLimit(`status:${await clientIp()}`, 60, 300))) {
    return <div className="card narrow" style={{ margin: "0 auto" }}><h1>{d.tooMany}</h1><p>{d.tryLater}</p></div>;
  }
  let b = ref && t ? await getBookingForCustomer(ref, t) : null;
  if (!b) {
    return (
      <div className="card narrow" style={{ margin: "0 auto" }}>
        <h1>{d.notFound}</h1>
        <p>{d.notFoundBody}</p>
        <Link className="btn" href="/contact">{d.navContact}</Link>
      </div>
    );
  }

  const payment = await db.selectFrom("payments").select(["provider", "provider_ref"]).where("booking_id", "=", b.id)
    .orderBy("created_at", "desc").executeTakeFirst();
  const manual = payment?.provider === MANUAL_PROVIDER;

  // الدفع الإلكتروني: العودة من صفحة الدفع ليست دليلًا — نستعلم من واجهة المزوّد الرسمية مباشرة.
  if (b.status === "pending_payment" && payment && !manual && (await rateLimit(`reconcile:${b.id}`, 20, 600))) {
    try { await syncPayment(payment.provider, payment.provider_ref, "reconcile"); } catch (e) { console.error("reconcile:", (e as Error).message); }
    b = (await getBookingForCustomer(ref, t))!;
  }
  if (b.status === "cancelled" && b.payment_status === "failed") {
    redirect(`/payment/failed?reason=${encodeURIComponent(b.cancel_reason ?? "payment_failed")}`);
  }

  const [rawContent, contact, bank, members] = await Promise.all([getSetting("content"), getSetting("contact"), getSetting("bank"), groupBookingsOf(b)]);
  const multi = members.length > 1;
  const total = members.filter((m) => m.status === b!.status).reduce((a, m) => a + m.price_halalas, 0);
  const content = contentFor(rawContent, lang);
  const confirmed = ["confirmed", "completed"].includes(b.status);
  const waText = d.waCoordinatorText(b.reference, fmtDay(b.day, lang), fmtTime(b.slot_start, lang));
  const pendingManual = b.status === "pending_payment" && manual;

  const details = (
    <table className="summary">
      <tbody>
        <tr><th scope="row">{d.reference}</th><td><strong dir="ltr">{b.reference}</strong></td></tr>
        <tr><th scope="row">{d.service}</th><td>{content.serviceName}</td></tr>
        {!multi && <tr><th scope="row">{d.patient}</th><td>{b.customer_name}</td></tr>}
        <tr><th scope="row">{d.date}</th><td>{fmtDay(b.day, lang)}</td></tr>
        {multi ? (
          <tr><th scope="row">{d.patientsTitle} ({members.length})</th><td>
            <ol style={{ margin: 0, paddingInlineStart: "1.2em" }}>
              {members.map((m) => <li key={m.id}>{m.customer_name} — {fmtTime(m.slot_start, lang)}{m.status !== b!.status && <span className="small muted"> ({d.bookingStatusAr[m.status]})</span>}</li>)}
            </ol>
            <div className="small muted">{d.ksaTime}</div>
          </td></tr>
        ) : (
          <tr><th scope="row">{d.time}</th><td>{fmtTime(b.slot_start, lang)} {d.ksaTime}</td></tr>
        )}
        <tr><th scope="row">{multi ? d.totalAmount : d.amount}</th><td>{fmtSar(multi ? total : b.price_halalas, lang)}</td></tr>
        <tr><th scope="row">{d.bookingStatus}</th><td>{pendingManual ? d.pendingUnconfirmed : d.bookingStatusAr[b.status]}</td></tr>
        {!pendingManual && <tr><th scope="row">{d.paymentStatus}</th><td>{d.paymentStatusAr[b.payment_status]}</td></tr>}
      </tbody>
    </table>
  );
  const attendance = content.attendanceNotes && (
    <div className="alert alert-info" style={{ whiteSpace: "pre-line", marginTop: 16 }}><strong>{d.attendance}</strong>{"\n"}{content.attendanceNotes}</div>
  );
  const mapButton = contact.mapUrl ? <div style={{ marginTop: 12 }}><MapButton url={contact.mapUrl} label={d.mapBtn} /></div> : null;
  const waButton = contact.coordinatorWhatsapp && (
    <a className="btn btn-wa btn-block" style={{ marginTop: 16 }} href={waLink(contact.coordinatorWhatsapp, waText)} target="_blank" rel="noopener noreferrer">
      {d.waCoordinator}
    </a>
  );

  if (pendingManual) {
    const [payMsg, receipts, bookingCfg] = await Promise.all([buildBookingMessage(members[0], "payment_request"), receiptsFor(b.id), getSetting("booking")]);
    const stage = stageOf(b);
    const notice = sp.receipt ? d.receiptMsg[sp.receipt] : null;
    const okNotice = sp.receipt === "ok" || sp.receipt === "dup" || sp.receipt === "step";
    const bankReady = Boolean(bank.accountName && (bank.iban || bank.accountNumber));
    const pendingTotal = members.filter((m) => m.status === "pending_payment").reduce((a, m) => a + m.price_halalas, 0);
    const amountLabel = fmtSar(pendingTotal, lang);
    const deadline = b.payment_due_at ? `${fmtWhen(b.payment_due_at, lang)} ${d.ksaTime}` : "—";
    const instructions = renderTemplate(lang === "en" ? bank.instructionsEn : bank.instructionsAr, { reference: ref, amount: amountLabel, deadline, service: content.serviceName });
    const rejected = stage === "receipt_rejected" ? receipts.find((r) => r.review_status === "rejected") : undefined;
    const showForm = stage !== "awaiting_transfer" || (sp.receipt && !okNotice);
    const today = riyadhDay();
    return (
      <div className="narrow" style={{ margin: "0 auto" }}>
        <div className="card">
          {stage === "receipt_submitted" && <AutoRefresh seconds={120} />}
          <p style={{ margin: "0 0 8px" }}><span className={`badge ${stage === "receipt_rejected" ? "badge-danger" : stage === "receipt_submitted" ? "badge-info" : "badge-warning"}`}>{stageLabel(stage, lang)}</span></p>
          <h1>{d.requestTitle}</h1>
          {details}
          <div className="alert alert-warning" style={{ marginTop: 16, marginBottom: 0 }}>{d.notConfirmedUntilReview}</div>
        </div>

        <section className="card" aria-labelledby="pay-title">
          <h2 id="pay-title">{d.payTitle}</h2>
          {bankReady ? (
            <>
              <table className="summary"><tbody>
                <tr><th scope="row">{d.beneficiary}</th><td>{bank.accountName}</td></tr>
                {bank.bankName && <tr><th scope="row">{d.bankNameLbl}</th><td>{bank.bankName}</td></tr>}
                {bank.iban && <tr><th scope="row">{d.ibanLbl}</th><td dir="ltr" style={{ textAlign: "end" }}><strong>{bank.iban}</strong></td></tr>}
                {bank.accountNumber && <tr><th scope="row">{d.accountLbl}</th><td dir="ltr" style={{ textAlign: "end" }}>{bank.accountNumber}</td></tr>}
                <tr className="total"><th scope="row">{d.amountDue}</th><td>{amountLabel}</td></tr>
                <tr><th scope="row">{d.transferDesc}</th><td dir="ltr" style={{ textAlign: "end" }}><strong>{ref}</strong></td></tr>
                <tr><th scope="row">{d.deadlineLbl}</th><td>{deadline}</td></tr>
              </tbody></table>
              <p style={{ marginTop: 12 }}>{instructions}</p>
              {bank.qrDataUrl && (
                // eslint-disable-next-line @next/next/no-img-element -- صورة مضمّنة من الإعدادات
                <img className="bank-qr" src={bank.qrDataUrl} alt={d.bankQrAlt} width={240} height={240} />
              )}
              <details style={{ marginTop: 8 }}>
                <summary className="small" style={{ cursor: "pointer" }}>{d.payMsgTitle}</summary>
                <pre className="pay-msg" dir={lang === "en" ? "ltr" : "rtl"}>{payMsg.body}</pre>
              </details>
            </>
          ) : (
            <div className="alert alert-info">{d.bankMissing}</div>
          )}
        </section>

        <section className="card" id="receipt" aria-labelledby="receipt-title">
          <h2 id="receipt-title">{d.receiptStepTitle}</h2>
          {notice && <div className={`alert ${okNotice ? "alert-success" : "alert-danger"}`} role="status">{notice}</div>}
          {rejected && (
            <div className="alert alert-danger" role="alert"><strong>{stageLabel("receipt_rejected", lang)}</strong>
              {rejected.review_reason && <div>{d.rejectReasonLbl}: {lang === "en" ? rejectReasonEn(rejected.review_reason) : rejected.review_reason}</div>}</div>
          )}
          {stage === "receipt_submitted" && !notice && <div className="alert alert-info">{d.submittedNote}</div>}
          <p><strong>{d.receiptRequiredText}</strong></p>
          {!showForm ? (
            <form method="post" action="/api/receipts">
              <input type="hidden" name="ref" value={ref} />
              <input type="hidden" name="t" value={t} />
              <input type="hidden" name="action" value="transferred" />
              <p className="small muted">{d.transferredHint}</p>
              <button className="btn btn-block" type="submit">{d.transferredBtn}</button>
            </form>
          ) : (
            <form className="receipt-form" method="post" action="/api/receipts" encType="multipart/form-data">
              <input type="hidden" name="ref" value={ref} />
              <input type="hidden" name="t" value={t} />
              <input type="hidden" name="action" value="upload" />
              {stage === "receipt_submitted" && <h3>{d.replaceTitle}</h3>}
              <div className="field">
                <label htmlFor="payerName">{d.payerNameLbl} <span aria-hidden="true" style={{ color: "var(--danger)" }}>*</span></label>
                <input id="payerName" name="payerName" type="text" required minLength={3} maxLength={100} autoComplete="off" aria-describedby="payer-hint" />
                <div className="hint" id="payer-hint">{d.payerNameHint}</div>
              </div>
              <div className="field">
                <label htmlFor="transferDate">{d.transferDateLbl} <span aria-hidden="true" style={{ color: "var(--danger)" }}>*</span></label>
                <input id="transferDate" name="transferDate" type="date" required max={today} dir="ltr" />
              </div>
              <div className="field">
                <label htmlFor="file">{d.receiptFileLbl} <span aria-hidden="true" style={{ color: "var(--danger)" }}>*</span></label>
                <input id="file" name="file" type="file" accept={RECEIPT_ACCEPT} required aria-describedby="file-hint" />
                <div className="hint" id="file-hint">{d.receiptFileHint(bookingCfg.receiptMaxMb)}</div>
              </div>
              <div className="field">
                <label className="checkbox"><input type="checkbox" name="ack" value="1" required /> <span>{d.receiptAck}</span></label>
              </div>
              <button className="btn btn-block" type="submit">{stage === "receipt_submitted" ? d.replaceBtn : d.receiptSubmitBtn}</button>
            </form>
          )}
          {receipts.length > 0 && <p className="small muted" style={{ marginTop: 12, marginBottom: 0 }}>{d.receiptCount(receipts.length)}</p>}
        </section>

        <div className="card">
          {attendance}
          {mapButton}
          {waButton}
          <p className="small muted" style={{ marginTop: 12 }}>{d.keepPage}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="narrow" style={{ margin: "0 auto" }}>
      {b.status === "pending_payment" ? (
        <div className="card" role="status">
          <AutoRefresh seconds={5} />
          <h1>{d.verifying}</h1>
          <p>{d.verifyingBody}</p>
          <p className="small muted">{d.reference}: <strong dir="ltr">{b.reference}</strong></p>
        </div>
      ) : (
        <div className="card">
          {confirmed && <div className="alert alert-success"><strong>{d.confirmedStrong}</strong>{d.confirmedBody}</div>}
          {b.status === "cancelled" && <div className="alert alert-danger">{d.cancelledBody} <Link href="/book">{d.newBooking}</Link></div>}
          {b.needs_review && <div className="alert alert-warning">{d.reviewing}</div>}
          <h1>{confirmed ? d.confirmTitle : d.statusTitle}</h1>
          {details}
          {confirmed && attendance}
          {confirmed && mapButton}
          {waButton}
          <p className="small muted" style={{ marginTop: 12 }}>{d.changeOrRefund[0]}<Link href="/policy">{d.changeOrRefund[1]}</Link>{d.changeOrRefund[2]}</p>
        </div>
      )}
    </div>
  );
}
