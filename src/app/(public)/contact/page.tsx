import type { Metadata } from "next";
import { getPublicContent } from "@/lib/content";
import { getSetting } from "@/lib/settings";
import { waLink } from "@/lib/notifications/templates";

export const metadata: Metadata = { title: "تواصل معنا" };

export default async function Contact({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const { content } = await getPublicContent((await searchParams).preview);
  const contact = await getSetting("contact");
  return (
    <article className="card narrow" style={{ margin: "0 auto" }}>
      <h1>تواصل معنا</h1>
      <p style={{ whiteSpace: "pre-line" }}>{content.contactText}</p>
      <div className="stack">
        {contact.coordinatorWhatsapp ? (
          <a className="btn btn-wa btn-block" href={waLink(contact.coordinatorWhatsapp, "السلام عليكم، لدي استفسار عن حجز موعد الرقية.")} target="_blank" rel="noopener noreferrer">
            مراسلة المنسق عبر واتساب
          </a>
        ) : (
          <div className="alert alert-info">لم تُضف بيانات التواصل بعد.</div>
        )}
        {contact.displayPhone && <p>الجوال: <a href={`tel:${contact.displayPhone}`} dir="ltr">{contact.displayPhone}</a></p>}
        {contact.email && <p>البريد: <a href={`mailto:${contact.email}`} dir="ltr">{contact.email}</a></p>}
      </div>
      <hr />
      <p className="small muted">لطلب التأجيل أو الاسترداد: راسل المنسق قبل موعدك بيوم على الأقل، واذكر رقم الحجز أو أرفق صورة رسالة التأكيد.</p>
    </article>
  );
}
