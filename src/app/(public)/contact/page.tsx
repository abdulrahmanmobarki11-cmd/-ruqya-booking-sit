import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { getPublicContent } from "@/lib/content";
import { contentFor } from "@/lib/i18n/content";
import { t } from "@/lib/i18n/dict";
import { getLang } from "@/lib/i18n/locale";
import { getSetting } from "@/lib/settings";
import { MapButton } from "@/components/MapButton";
import { SupportHours } from "@/components/SupportHours";

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("/contact", await getLang());
}

/** التواصل وخدمة العملاء: عبر واتساب فقط، مع ساعات الرد (منفصلة عن مواعيد الجلسات). */
export default async function Contact({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const lang = await getLang();
  const d = t(lang);
  const content = contentFor((await getPublicContent((await searchParams).preview)).content, lang);
  const contact = await getSetting("contact");
  return (
    <div className="narrow" style={{ margin: "0 auto" }}>
      <SupportHours contact={contact} lang={lang} headingLevel={1} />
      <section className="card">
        <p style={{ whiteSpace: "pre-line" }}>{content.contactText}</p>
        <p className="small">{d.locationLine}</p>
        <MapButton url={contact.mapUrl} label={d.mapBtn} />
        <hr />
        <p className="small muted" style={{ marginBottom: 0 }}>{d.contactFoot}</p>
      </section>
    </div>
  );
}
