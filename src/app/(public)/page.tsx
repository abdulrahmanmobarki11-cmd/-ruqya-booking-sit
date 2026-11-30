import type { Metadata } from "next";
import { pageMeta, serviceJsonLd } from "@/lib/seo";
import { JsonLd } from "@/components/JsonLd";
import Link from "next/link";
import { Announcements } from "@/components/Announcements";
import { Prose } from "@/components/Prose";
import { MapButton } from "@/components/MapButton";
import { BookingClosed } from "@/components/BookingClosed";
import { bookingOpen } from "@/lib/readiness";
import { SupportHours } from "@/components/SupportHours";
import { getCalendar } from "@/lib/booking/availability";
import { getPublicContent } from "@/lib/content";
import { contentFor } from "@/lib/i18n/content";
import { t } from "@/lib/i18n/dict";
import { fmtDay, fmtSar, fmtTime } from "@/lib/i18n/format";
import { getLang } from "@/lib/i18n/locale";
import { getSetting } from "@/lib/settings";

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("/", await getLang());
}

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const sp = await searchParams;
  const lang = await getLang();
  const d = t(lang);
  const { content: raw, isPreview } = await getPublicContent(sp.preview);
  const open = await bookingOpen();
  const [booking, { nearest }, contact] = await Promise.all([getSetting("booking"), open ? getCalendar() : Promise.resolve({ nearest: null }), getSetting("contact")]);
  const content = contentFor(raw, lang, fmtSar(booking.priceHalalas, lang));
  return (
    <div className="narrow" style={{ margin: "0 auto" }}>
      <JsonLd data={serviceJsonLd({ lang, description: content.aboutSheikh || content.intro, priceSar: booking.priceHalalas / 100 })} />
      {isPreview && <div className="alert alert-info">{d.previewNote}</div>}
      <Announcements lang={lang} />
      <section className="card hero">
        <h1>{content.serviceName}</h1>
        <p>{content.intro}</p>
        <div className="row" style={{ marginBottom: 16 }}>
          <span className="price-tag">{fmtSar(booking.priceHalalas, lang)} <span className="small">{d.perSession}</span></span>
          <span className="badge">{d.duration}</span>
        </div>
        {!open ? (
          <BookingClosed lang={lang} whatsapp={contact.coordinatorWhatsapp} />
        ) : nearest ? (
          <div className="nearest">
            <div className="small muted">{d.nearest}</div>
            <div className="nearest-day">{fmtDay(nearest.day, lang)}</div>
            <div className="nearest-time">{fmtTime(new Date(nearest.start), lang)}</div>
            <Link href="/book" className="btn btn-block">{d.bookNow}</Link>
          </div>
        ) : (
          <>
            <div className="alert alert-info">{d.noSlotsNow}</div>
            <Link href="/book" className="btn btn-secondary btn-block">{d.showCalendar}</Link>
          </>
        )}
      </section>
      {content.aboutSheikh && (
        <section className="card" aria-labelledby="about">
          <h2 id="about">{d.aboutTitle}</h2>
          <Prose text={content.aboutSheikh} />
        </section>
      )}
      {content.ruqyahMethod && (
        <section className="card" aria-labelledby="method">
          <h2 id="method">{d.methodTitle}</h2>
          <Prose text={content.ruqyahMethod} />
        </section>
      )}
      {content.sessionInfo && (
        <section className="card session-info" aria-labelledby="session">
          <h2 id="session">{d.sessionTitle}</h2>
          <Prose text={content.sessionInfo} />
          <Link href={isPreview ? "/service?preview=draft" : "/service"}>{d.sessionMore}</Link>
        </section>
      )}
      {content.attendanceNotes && (
        <section className="card">
          <h2>{d.attendance}</h2>
          <p style={{ whiteSpace: "pre-line", margin: 0 }}>{content.attendanceNotes}</p>
          {contact.mapUrl && <div style={{ marginTop: 12 }}><MapButton url={contact.mapUrl} label={d.mapBtn} /></div>}
        </section>
      )}
      <section className="card">
        <h2>{d.howTo}</h2>
        <Prose text={content.howItWorks} />
        <p className="small muted" style={{ margin: 0 }}>
          {lang === "en" ? <>Before booking, please read the <Link href="/policy">booking policy</Link> and the <Link href="/privacy">privacy policy</Link>.</>
            : <>قبل الحجز يُرجى قراءة <Link href="/policy">سياسة الحجز والتأجيل والاسترداد</Link> و<Link href="/privacy">سياسة الخصوصية</Link>.</>}
        </p>
      </section>
      <SupportHours contact={contact} lang={lang} />
    </div>
  );
}
