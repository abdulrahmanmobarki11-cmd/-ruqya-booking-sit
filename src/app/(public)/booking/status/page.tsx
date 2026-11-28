import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AutoRefresh } from "@/components/AutoRefresh";
import { db } from "@/lib/db";
import { getBookingForCustomer, groupBookingsOf, MANUAL_PROVIDER } from "@/lib/booking/service";
import { buildBookingMessage } from "@/lib/notifications/notify";
import { receiptsFor } from "@/lib/payments/receipts";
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
    const [payMsg, receipts] = await Promise.all([buildBookingMessage(members[0], "payment_request"), receiptsFor(b.id)]);
    const notice = sp.receipt ? d.receiptMsg[sp.receipt] : null;
    const bankReady = Boolean(bank.accountName && (bank.iban || bank.accountNumber));
    return (
      <div className="narrow" style={{ margin: "0 auto" }}>
        <div className="card">
          <AutoRefresh seconds={120} />
          <div className="alert alert-warning">
            <strong>{d.receivedStrong}</strong><br />
            {d.receivedBody}
            {b.payment_due_at && d.payBefore(fmtWhen(b.payment_due_at, lang))}
          </div>
          <h1>{d.requestTitle}</h1>
          {details}
        </div>

        <section className="card" aria-labelledby="pay-title">
          <h2 id="pay-title">{d.payTitle}</h2>
          {bankReady ? (
            <>
              {bank.qrDataUrl && (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element -- صورة مضمّنة من الإعدادات */}
                  <img className="bank-qr" src={bank.qrDataUrl} alt={d.bankQrAlt} />
                  <p style={{ textAlign: "center", marginTop: 0 }}><a href={bank.qrDataUrl} download="bank-qr.png" className="small">{d.bankQrDownload}</a></p>
                </>
              )}
              <h3>{d.payMsgTitle}</h3>
              <pre className="pay-msg" dir={lang === "en" ? "ltr" : "rtl"}>{payMsg.body}</pre>
            </>
          ) : (
            <div className="alert alert-info">{d.bankMissing}</div>
          )}
        </section>

        <section className="card" id="receipt" aria-labelledby="receipt-title">
          <h2 id="receipt-title">{d.receiptTitle}</h2>
          {notice && <div className={`alert ${sp.receipt === "ok" || sp.receipt === "dup" ? "alert-success" : "alert-danger"}`} role="status">{notice}</div>}
          {receipts.length > 0 && <p><strong>{d.receiptCount(receipts.length)}</strong></p>}
          <form className="receipt-form" method="post" action="/api/receipts" encType="multipart/form-data">
            <input type="hidden" name="ref" value={ref} />
            <input type="hidden" name="t" value={t} />
            <div className="field">
              <label htmlFor="file">{d.receiptTitle} (PDF)</label>
              <input id="file" name="file" type="file" accept="application/pdf,.pdf" required aria-describedby="file-hint" />
              <div className="hint" id="file-hint">{d.receiptHint}</div>
            </div>
            <button className="btn btn-block" type="submit">{d.receiptBtn}</button>
          </form>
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
