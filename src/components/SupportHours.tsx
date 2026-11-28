import type { ContactSettings } from "@/lib/settings";
import { t } from "@/lib/i18n/dict";
import type { Lang } from "@/lib/i18n/format";
import { waLink } from "@/lib/notifications/templates";
import { describeSupportHours, inquiryOnlyNote, isWithinSupportHours } from "@/lib/support-hours";

/**
 * قسم «التواصل وخدمة العملاء»: ساعات الرد على واتساب (منفصلة عن جدول جلسات الرقية).
 * لا يُعرض زر واتساب إن لم يُضبط الرقم في الإعدادات (ويظهر للمنسق تنبيه في لوحته).
 */
export function SupportHours({ contact, lang, headingLevel = 2, now = new Date() }: {
  contact: ContactSettings; lang: Lang; headingLevel?: 1 | 2; now?: Date;
}) {
  const d = t(lang);
  const lines = describeSupportHours(contact.supportHours ?? [], lang);
  const note = inquiryOnlyNote(contact.supportHours ?? [], lang);
  const outside = lines.length > 0 && !isWithinSupportHours(contact.supportHours, now);
  const H = headingLevel === 1 ? "h1" : "h2";
  return (
    <section className="card" aria-labelledby="support-title">
      <H id="support-title">{d.supportTitle}</H>
      <p><strong>{d.supportWaOnly}</strong></p>
      {lines.length > 0 && (
        <>
          <h3 style={{ marginBottom: 6 }}>{d.supportHoursLabel}</h3>
          <ul>{lines.map((l) => <li key={l}>{l}</li>)}</ul>
        </>
      )}
      {note && <p>{note}</p>}
      {outside && <div className="alert alert-info">{d.supportOutside}</div>}
      {contact.coordinatorWhatsapp && (
        <a className="btn btn-wa btn-block" href={waLink(contact.coordinatorWhatsapp, d.contactWaText)} target="_blank" rel="noopener noreferrer">{d.supportWaBtn}</a>
      )}
      {lines.length > 0 && <p className="small muted" style={{ marginBottom: 0, marginTop: 12 }}>{d.supportHoursNote}</p>}
    </section>
  );
}
