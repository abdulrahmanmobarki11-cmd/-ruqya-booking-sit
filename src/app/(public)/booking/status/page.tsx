import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AutoRefresh } from "@/components/AutoRefresh";
import { db } from "@/lib/db";
import { getBookingForCustomer, MANUAL_PROVIDER } from "@/lib/booking/service";
import { BOOKING_STATUS_AR, PAYMENT_STATUS_AR } from "@/lib/booking/statuses";
import { waLink, renderTemplate, bookingVars } from "@/lib/notifications/templates";
import { syncPayment } from "@/lib/payments/sync";
import { rateLimit } from "@/lib/ratelimit";
import { clientIp } from "@/lib/request";
import { getSetting } from "@/lib/settings";
import { formatDayAr, formatSar, formatTimeAr, formatWhenAr } from "@/lib/time";

export const metadata: Metadata = { title: "حالة الحجز", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function StatusPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ref = sp.ref ?? "", t = sp.t ?? "";
  if (!(await rateLimit(`status:${await clientIp()}`, 60, 300))) {
    return <div className="card narrow" style={{ margin: "0 auto" }}><h1>طلبات كثيرة</h1><p>يرجى المحاولة بعد قليل.</p></div>;
  }
  let b = ref && t ? await getBookingForCustomer(ref, t) : null;
  if (!b) {
    return (
      <div className="card narrow" style={{ margin: "0 auto" }}>
        <h1>لم نعثر على الحجز</h1>
        <p>الرابط غير صحيح أو منتهي. تواصل معنا واذكر رقم الحجز.</p>
        <Link className="btn" href="/contact">تواصل معنا</Link>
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

  const [content, contact, templates] = await Promise.all([getSetting("content"), getSetting("contact"), getSetting("templates")]);
  const confirmed = ["confirmed", "completed"].includes(b.status);
  const waText = renderTemplate(templates.customerWhatsapp, bookingVars(b, content.serviceName, ""));
  const pendingManual = b.status === "pending_payment" && manual;

  const details = (
    <table className="summary">
      <tbody>
        <tr><th scope="row">رقم الحجز</th><td><strong dir="ltr">{b.reference}</strong></td></tr>
        <tr><th scope="row">الخدمة</th><td>{content.serviceName}</td></tr>
        <tr><th scope="row">المريض</th><td>{b.customer_name}</td></tr>
        <tr><th scope="row">التاريخ</th><td>{formatDayAr(b.day)}</td></tr>
        <tr><th scope="row">الوقت</th><td>{formatTimeAr(b.slot_start)} (بتوقيت السعودية)</td></tr>
        <tr><th scope="row">المبلغ</th><td>{formatSar(b.price_halalas)}</td></tr>
        <tr><th scope="row">حالة الحجز</th><td>{pendingManual ? "بانتظار الدفع (غير مؤكد بعد)" : BOOKING_STATUS_AR[b.status]}</td></tr>
        {!pendingManual && <tr><th scope="row">حالة الدفع</th><td>{PAYMENT_STATUS_AR[b.payment_status]}</td></tr>}
      </tbody>
    </table>
  );
  const attendance = content.attendanceNotes && (
    <div className="alert alert-info" style={{ whiteSpace: "pre-line", marginTop: 16 }}><strong>تعليمات الحضور</strong>{"\n"}{content.attendanceNotes}</div>
  );
  const waButton = contact.coordinatorWhatsapp && (
    <a className="btn btn-wa btn-block" style={{ marginTop: 16 }} href={waLink(contact.coordinatorWhatsapp, waText)} target="_blank" rel="noopener noreferrer">
      مراسلة المنسق عبر واتساب
    </a>
  );

  if (pendingManual) {
    return (
      <div className="narrow" style={{ margin: "0 auto" }}>
        <div className="card">
          <AutoRefresh seconds={30} />
          <div className="alert alert-warning">
            <strong>استلمنا طلب حجزك، والموعد غير مؤكد بعد.</strong><br />
            سيتواصل معك المنسق عبر واتساب على الرقم الذي أدخلته لإتمام الدفع بالتحويل البنكي.
            {b.payment_due_at && <> يجب السداد قبل <strong>{formatWhenAr(b.payment_due_at)}</strong>، وإلا يُلغى الموعد.</>}
          </div>
          <h1>طلب الحجز</h1>
          {details}
          {attendance}
          {waButton}
          <p className="small muted" style={{ marginTop: 12 }}>احتفظ بهذه الصفحة أو برقم الحجز. ستتحدث الحالة هنا بعد تأكيد الدفع.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="narrow" style={{ margin: "0 auto" }}>
      {b.status === "pending_payment" ? (
        <div className="card" role="status">
          <AutoRefresh seconds={5} />
          <h1>جارٍ التحقق من الدفع…</h1>
          <p>ننتظر تأكيد بوابة الدفع. ستتحدث هذه الصفحة تلقائيًا.</p>
          <p className="small muted">رقم الحجز: <strong dir="ltr">{b.reference}</strong></p>
        </div>
      ) : (
        <div className="card">
          {confirmed && <div className="alert alert-success"><strong>تم تأكيد حجزك.</strong> احتفظ برقم الحجز أو بلقطة شاشة لهذه الصفحة.</div>}
          {b.status === "cancelled" && <div className="alert alert-danger">أُلغي هذا الحجز. يمكنك <Link href="/book">حجز موعد جديد</Link> حسب المواعيد المتوفرة.</div>}
          {b.needs_review && <div className="alert alert-warning">حجزك قيد المراجعة من المنسق، وسيتواصل معك قريبًا.</div>}
          <h1>{confirmed ? "تأكيد الحجز" : "حالة الحجز"}</h1>
          {details}
          {confirmed && attendance}
          {waButton}
          <p className="small muted" style={{ marginTop: 12 }}>لطلب التأجيل أو الاسترداد راجع <Link href="/policy">سياسة الحجز</Link>.</p>
        </div>
      )}
    </div>
  );
}
