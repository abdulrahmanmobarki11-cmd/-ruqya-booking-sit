import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AutoRefresh } from "@/components/AutoRefresh";
import { db } from "@/lib/db";
import { getBookingForCustomer, MANUAL_PROVIDER } from "@/lib/booking/service";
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

  const [rawContent, contact] = await Promise.all([getSetting("content"), getSetting("contact")]);
  const content = contentFor(rawContent, lang);
  const confirmed = ["confirmed", "completed"].includes(b.status);
  const waText = d.waCoordinatorText(b.reference, fmtDay(b.day, lang), fmtTime(b.slot_start, lang));
  const pendingManual = b.status === "pending_payment" && manual;

  const details = (
    <table className="summary">
      <tbody>
        <tr><th scope="row">{d.reference}</th><td><strong dir="ltr">{b.reference}</strong></td></tr>
        <tr><th scope="row">{d.service}</th><td>{content.serviceName}</td></tr>
        <tr><th scope="row">{d.patient}</th><td>{b.customer_name}</td></tr>
        <tr><th scope="row">{d.date}</th><td>{fmtDay(b.day, lang)}</td></tr>
        <tr><th scope="row">{d.time}</th><td>{fmtTime(b.slot_start, lang)} {d.ksaTime}</td></tr>
        <tr><th scope="row">{d.amount}</th><td>{fmtSar(b.price_halalas, lang)}</td></tr>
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
    return (
      <div className="narrow" style={{ margin: "0 auto" }}>
        <div className="card">
          <AutoRefresh seconds={30} />
          <div className="alert alert-warning">
            <strong>{d.receivedStrong}</strong><br />
            {d.receivedBody}
            {b.payment_due_at && d.payBefore(fmtWhen(b.payment_due_at, lang))}
          </div>
          <h1>{d.requestTitle}</h1>
          {details}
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
