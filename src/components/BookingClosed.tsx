import Link from "next/link";
import { t } from "@/lib/i18n/dict";
import type { Lang } from "@/lib/i18n/format";
import { waLink } from "@/lib/notifications/templates";

/** يظهر بدل نموذج الحجز حين لا تكتمل جاهزية استقبال الحجوزات — بلا بيانات تجريبية ولا بيانات تحويل. */
export function BookingClosed({ lang, whatsapp }: { lang: Lang; whatsapp: string }) {
  const d = t(lang);
  return (
    <section className="card" aria-labelledby="closed-title">
      <h2 id="closed-title">{d.bookingClosedTitle}</h2>
      <p>{d.bookingClosedBody}</p>
      <div className="stack">
        {whatsapp && <a className="btn btn-wa btn-block" href={waLink(whatsapp, d.contactWaText)} target="_blank" rel="noopener noreferrer">{d.supportWaBtn}</a>}
        <Link className="btn btn-secondary btn-block" href={lang === "en" ? "/service?lang=en" : "/service"}>{d.sessionMore}</Link>
      </div>
    </section>
  );
}
