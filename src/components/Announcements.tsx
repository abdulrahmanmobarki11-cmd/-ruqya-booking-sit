import { getVisibleAnnouncements } from "@/lib/booking/availability";
import { fmtDay, type Lang } from "@/lib/i18n/format";
import { t } from "@/lib/i18n/dict";

export async function Announcements({ lang = "ar" }: { lang?: Lang }) {
  const items = await getVisibleAnnouncements();
  if (!items.length) return null;
  const d = t(lang);
  return (
    <>
      {items.map((a) => (
        <section key={a.id} className="alert alert-warning announcement" role="status">
          <h3>{lang === "en" ? a.titleEn || "Announcement" : a.title}</h3>
          {lang === "en" && a.bodyEn ? <p style={{ whiteSpace: "pre-line", marginBottom: 6 }}>{a.bodyEn}</p>
            : <p dir="rtl" lang="ar" style={{ whiteSpace: "pre-line", marginBottom: 6 }}>{a.body}</p>}
          {a.vacationEnd && (
            <p style={{ margin: 0 }}>
              {a.vacationStart && <>{d.vacationRange(fmtDay(a.vacationStart, lang), fmtDay(a.vacationEnd, lang))} </>}
              <strong>{a.returnDay ? d.firstWorkday(fmtDay(a.returnDay, lang)) : d.resumeTba}</strong>
            </p>
          )}
        </section>
      ))}
    </>
  );
}
