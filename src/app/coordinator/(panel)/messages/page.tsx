import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { TemplatePreview } from "@/components/TemplatePreview";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { integrationStatus } from "@/lib/env";
import { SAMPLE_VARS, SAMPLE_VARS_EN } from "@/lib/notifications/templates";
import { getSetting } from "@/lib/settings";
import { formatDateTimeAr } from "@/lib/time";
import { saveTemplatesAction } from "./actions";

const ST = { sent: ["أُرسلت", "badge-success"], failed: ["فشلت", "badge-danger"], pending_setup: ["تنتظر الإعداد", "badge-warning"] } as const;

export default async function Messages() {
  await requireUser("messages.manage");
  const [templates, log] = await Promise.all([
    getSetting("templates"),
    db.selectFrom("notifications").leftJoin("bookings", "bookings.id", "notifications.booking_id")
      .select(["notifications.id", "notifications.kind", "notifications.status", "notifications.error", "notifications.created_at", "bookings.reference", "bookings.id as bid"])
      .orderBy("notifications.created_at", "desc").limit(100).execute(),
  ]);
  const wa = integrationStatus().whatsapp;
  return (
    <>
      <h1>الرسائل والقوالب</h1>
      <div className={`alert ${wa.configured ? "alert-success" : "alert-warning"}`}>
        {wa.configured ? "خدمة WhatsApp Business API مهيأة. تُرسل رسائل التأكيد والتذكير آليًا بالقوالب المعتمدة لدى Meta." :
          "خدمة واتساب الآلية غير مفعّلة: لا تُرسل أي رسالة آليًا، وتُسجَّل الرسائل بحالة «تنتظر الإعداد». استخدم زر «إرسال يدوي عبر واتساب» في صفحة الحجز."}
        {" "}لا تُرسل رسائل تسويقية.
      </div>
      <section className="card">
        <h2>القوالب</h2>
        <p className="small muted">المتغيرات: {"{name} {service} {reference} {date} {time} {amount} {contact} {attendance} {deadline} {bank} {link} {location}"}. عند تفعيل Cloud API يجب أن يطابق نص القالب المعتمد لدى Meta هذا النص، لأن Meta ترسل نصها المعتمد مع المتغيرات.</p>
        <ActionForm action={saveTemplatesAction}>
          <TemplatePreview name="confirmation" label="رسالة تأكيد الحجز" initial={templates.confirmation} sample={{ ...SAMPLE_VARS }} />
          <TemplatePreview name="paymentRequest" label="رسالة طلب الدفع (تحويل بنكي)" initial={templates.paymentRequest} sample={{ ...SAMPLE_VARS }} />
          <TemplatePreview name="cancelledUnpaid" label="رسالة الإلغاء لعدم السداد" initial={templates.cancelledUnpaid} sample={{ ...SAMPLE_VARS }} />
          <TemplatePreview name="reminder" label="رسالة التذكير" initial={templates.reminder} sample={{ ...SAMPLE_VARS }} />
          <TemplatePreview name="customerWhatsapp" label="رسالة العميل الجاهزة للمنسق (زر واتساب)" initial={templates.customerWhatsapp} sample={{ ...SAMPLE_VARS }} />
          <h3 style={{ marginTop: 16 }}>النسخ الإنجليزية (تُرسل لمن حجز بالإنجليزية)</h3>
          <TemplatePreview name="confirmationEn" label="Booking confirmation (English)" initial={templates.confirmationEn} sample={{ ...SAMPLE_VARS_EN }} />
          <TemplatePreview name="paymentRequestEn" label="Payment request (English)" initial={templates.paymentRequestEn} sample={{ ...SAMPLE_VARS_EN }} />
          <TemplatePreview name="cancelledUnpaidEn" label="Cancellation for non-payment (English)" initial={templates.cancelledUnpaidEn} sample={{ ...SAMPLE_VARS_EN }} />
          <TemplatePreview name="reminderEn" label="Reminder (English)" initial={templates.reminderEn} sample={{ ...SAMPLE_VARS_EN }} />
          <SubmitButton>حفظ القوالب</SubmitButton>
        </ActionForm>
      </section>
      <section className="card">
        <h2>سجل الرسائل</h2>
        <div className="table-wrap"><table className="data"><thead><tr><th>الوقت</th><th>الحجز</th><th>النوع</th><th>الحالة</th><th>ملاحظة</th></tr></thead><tbody>
          {log.map((n) => <tr key={n.id}><td>{formatDateTimeAr(n.created_at)}</td><td>{n.bid ? <Link href={`/coordinator/bookings/${n.bid}`} dir="ltr">{n.reference}</Link> : "—"}</td>
            <td>{({ confirmation: "تأكيد", reminder: "تذكير", manual: "يدوية", cancellation: "إلغاء", payment_request: "طلب دفع", schedule_update: "تحديث المواقيت" } as const)[n.kind]}</td><td><span className={`badge ${ST[n.status][1]}`}>{ST[n.status][0]}</span></td><td className="wrap small">{n.error}</td></tr>)}
          {log.length === 0 && <tr><td colSpan={5} className="muted">لا توجد رسائل.</td></tr>}
        </tbody></table></div>
      </section>
    </>
  );
}
