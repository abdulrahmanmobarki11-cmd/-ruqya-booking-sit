import type { Metadata } from "next";
import { faqJsonLd, pageMeta, parseFaq, serviceJsonLd } from "@/lib/seo";
import { JsonLd } from "@/components/JsonLd";
import Link from "next/link";
import { Faq } from "@/components/Faq";
import { Prose } from "@/components/Prose";
import { getPublicContent } from "@/lib/content";
import { contentFor } from "@/lib/i18n/content";
import { t } from "@/lib/i18n/dict";
import { fmtSar } from "@/lib/i18n/format";
import { getLang } from "@/lib/i18n/locale";
import { getSetting } from "@/lib/settings";

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("/service", await getLang());
}

/** صفحة تفاصيل الخدمة: نبذة الشيخ، منهج الرقية، طبيعة الجلسة، الأسئلة الشائعة. */
export default async function ServicePage({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const lang = await getLang();
  const d = t(lang);
  const [{ content: raw, isPreview }, booking] = await Promise.all([getPublicContent((await searchParams).preview), getSetting("booking")]);
  const c = contentFor(raw, lang, fmtSar(booking.priceHalalas, lang));
  return (
    <div className="narrow" style={{ margin: "0 auto" }}>
      <JsonLd data={serviceJsonLd({ lang, description: c.aboutSheikh || c.intro, priceSar: booking.priceHalalas / 100 })} />
      {c.faq && parseFaq(c.faq).length > 0 && <JsonLd data={faqJsonLd(parseFaq(c.faq))} />}
      {isPreview && <div className="alert alert-info">{d.previewNote}</div>}
      <h1>{d.serviceTitle}</h1>
      {c.aboutSheikh && (
        <section className="card" aria-labelledby="about"><h2 id="about">{d.aboutTitle}</h2><Prose text={c.aboutSheikh} /></section>
      )}
      {c.ruqyahMethod && (
        <section className="card" aria-labelledby="method"><h2 id="method">{d.methodTitle}</h2><Prose text={c.ruqyahMethod} /></section>
      )}
      {c.sessionInfo && (
        <section className="card session-info" aria-labelledby="session" id="session-terms">
          <h2 id="session">{d.sessionTitle}</h2>
          <Prose text={c.sessionInfo} />
        </section>
      )}
      {c.faq && (
        <section className="card" aria-labelledby="faq" id="faq"><h2 id="faq">{d.faqTitle}</h2><Faq text={c.faq} /></section>
      )}
      <Link href="/book" className="btn btn-block">{d.bookNow}</Link>
    </div>
  );
}
