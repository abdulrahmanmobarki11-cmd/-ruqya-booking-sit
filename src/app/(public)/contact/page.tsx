import type { Metadata } from "next";
import { getPublicContent } from "@/lib/content";
import { contentFor } from "@/lib/i18n/content";
import { t } from "@/lib/i18n/dict";
import { getLang } from "@/lib/i18n/locale";
import { getSetting } from "@/lib/settings";
import { waLink } from "@/lib/notifications/templates";
import { MapButton } from "@/components/MapButton";

export async function generateMetadata(): Promise<Metadata> {
  return { title: t(await getLang()).contactTitle };
}

export default async function Contact({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const lang = await getLang();
  const d = t(lang);
  const content = contentFor((await getPublicContent((await searchParams).preview)).content, lang);
  const contact = await getSetting("contact");
  return (
    <article className="card narrow" style={{ margin: "0 auto" }}>
      <h1>{d.contactTitle}</h1>
      <p style={{ whiteSpace: "pre-line" }}>{content.contactText}</p>
      <div className="stack">
        {contact.coordinatorWhatsapp ? (
          <a className="btn btn-wa btn-block" href={waLink(contact.coordinatorWhatsapp, d.contactWaText)} target="_blank" rel="noopener noreferrer">{d.contactWa}</a>
        ) : (
          <div className="alert alert-info">{d.contactNone}</div>
        )}
        <MapButton url={contact.mapUrl} label={d.mapBtn} />
        {contact.displayPhone && <p>{d.phone}: <a href={`tel:${contact.displayPhone}`} dir="ltr">{contact.displayPhone}</a></p>}
        {contact.email && <p>{d.email}: <a href={`mailto:${contact.email}`} dir="ltr">{contact.email}</a></p>}
      </div>
      <hr />
      <p className="small muted">{d.contactFoot}</p>
    </article>
  );
}
