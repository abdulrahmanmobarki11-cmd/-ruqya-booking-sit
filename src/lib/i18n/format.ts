/** منسّقات التاريخ والوقت والمبالغ حسب لغة العميل (تعمل في الخادم والمتصفح). */
import { riyadhDay, riyadhMinutes, riyadhToDate, TZ } from "@/lib/time";

export type Lang = "ar" | "en";
export const LANGS: Lang[] = ["ar", "en"];
export const isLang = (v: unknown): v is Lang => v === "ar" || v === "en";

const noon = (day: string) => { const [y, m, d] = day.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d, 12)); };
const cache = new Map<string, Intl.DateTimeFormat>();
const fmt = (locale: string, o: Intl.DateTimeFormatOptions) => {
  const k = locale + JSON.stringify(o);
  if (!cache.has(k)) cache.set(k, new Intl.DateTimeFormat(locale, o));
  return cache.get(k)!;
};
const G = { ar: "ar-SA-u-ca-gregory-nu-latn", en: "en-GB-u-ca-gregory" } as const;
const H = { ar: "ar-SA-u-ca-islamic-umalqura-nu-latn", en: "en-u-ca-islamic-umalqura" } as const;

function hijri(day: string, lang: Lang, withYear = true) {
  const s = fmt(H[lang], { timeZone: "UTC", day: "numeric", month: "long", ...(withYear ? { year: "numeric" } : {}) }).format(noon(day));
  if (!withYear) return s;
  return lang === "ar" ? `${s.replace(/\s*هـ$/, "")} هـ` : `${s.replace(/\s*AH$/, "")} AH`;
}

/** «الأحد، 29 نوفمبر 2026 م — 19 جمادى الآخرة 1448 هـ» / «Sunday, 29 November 2026 — 19 Jumada II 1448 AH» */
export function fmtDay(day: string, lang: Lang) {
  const g = fmt(G[lang], { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(noon(day));
  return lang === "ar" ? `${g} م — ${hijri(day, lang)}` : `${g} — ${hijri(day, lang)}`;
}
export function fmtDayShort(day: string, lang: Lang) {
  const g = fmt(G[lang], { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(noon(day));
  return `${g} — ${hijri(day, lang, false)}`;
}
export function fmtHijriDayNum(day: string, lang: Lang) {
  return fmt(H[lang], { timeZone: "UTC", day: "numeric" }).format(noon(day)).replace(/\D/g, "");
}
/** «4:50 مساءً» / «4:50 PM»، و«1:30 ليلًا» بعد منتصف الليل */
export function fmtTime(at: Date, lang: Lang) {
  if (lang === "en") return fmt("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true }).format(at);
  const s = fmt("ar-SA-u-nu-latn", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true }).format(at);
  if (s.includes("ص")) return riyadhMinutes(at) < 4 * 60 ? s.replace("ص", "ليلًا") : s.replace("ص", "صباحًا");
  return s.replace("م", "مساءً");
}
export function fmtMinutes(minutes: number, day: string, lang: Lang) { return fmtTime(riyadhToDate(day, minutes), lang); }
export function fmtWhen(at: Date, lang: Lang) {
  return lang === "ar" ? `${fmtDayShort(riyadhDay(at), lang)}، الساعة ${fmtTime(at, lang)}` : `${fmtDayShort(riyadhDay(at), lang)}, ${fmtTime(at, lang)}`;
}
export function fmtSar(halalas: number, lang: Lang) {
  const v = halalas / 100, n = Number.isInteger(v) ? String(v) : v.toFixed(2);
  return lang === "ar" ? `${n} ريال` : `SAR ${n}`;
}
export function fmtMonthTitle(day: string, lang: Lang) {
  return fmt(G[lang], { month: "long", year: "numeric", timeZone: "UTC" }).format(noon(day));
}

/** أسماء الفترات بالإنجليزية (الاسم العربي يُدار من الإعدادات) */
const PERIOD_EN: Record<string, string> = { asr: "Asr period", maghrib: "Maghrib period", isha: "After Isha", ramadan: "After Taraweeh" };
export function periodLabel(key: string, arLabel: string, lang: Lang, enLabel?: string | null) {
  return lang === "ar" ? arLabel : enLabel || PERIOD_EN[key] || arLabel;
}
