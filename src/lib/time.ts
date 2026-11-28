/**
 * أدوات الوقت. المنطقة الزمنية الرسمية للخدمة Asia/Riyadh.
 * السعودية لا تطبّق التوقيت الصيفي، لكننا نحسب الإزاحة عبر Intl بدل افتراضها، ليبقى الكود صحيحًا إن تغيّر ذلك.
 */
export const TZ = "Asia/Riyadh";

/** إزاحة المنطقة الزمنية بالدقائق لتاريخ معيّن (Riyadh = +180). */
export function tzOffsetMinutes(at: Date, timeZone = TZ): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(at);
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour") % 24, g("minute"), g("second"));
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60000);
}

/** يحوّل (تاريخ YYYY-MM-DD + دقائق منذ منتصف الليل بتوقيت الرياض) إلى لحظة UTC. */
export function riyadhToDate(day: string, minutes: number): Date {
  const [y, m, d] = day.split("-").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, 0, minutes));
  const off = tzOffsetMinutes(guess);
  return new Date(guess.getTime() - off * 60000);
}

/** دقائق منذ منتصف الليل بتوقيت الرياض للحظة معيّنة. */
export function riyadhMinutes(at: Date): number {
  const shifted = new Date(at.getTime() + tzOffsetMinutes(at) * 60000);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

/** تاريخ اليوم (YYYY-MM-DD) بتوقيت الرياض للحظة معيّنة. */
export function riyadhDay(at: Date = new Date()): string {
  const shifted = new Date(at.getTime() + tzOffsetMinutes(at) * 60000);
  return shifted.toISOString().slice(0, 10);
}

/** يوم الأسبوع (0=الأحد) لتاريخ YYYY-MM-DD. */
export function weekday(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function isValidDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const [y, m, d] = day.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function parseHHMM(s: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) throw new Error(`صيغة وقت غير صحيحة: ${s}`);
  const h = Number(m[1]), min = Number(m[2]);
  if (h > 23 || min > 59) throw new Error(`وقت غير صحيح: ${s}`);
  return h * 60 + min;
}

export function formatHHMM(minutes: number): string {
  const mm = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(mm / 60), m = mm % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

// ---------- التنسيق العربي ----------
const timeFmt = new Intl.DateTimeFormat("ar-SA-u-nu-latn", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true });
const dayFmt = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });
const dayShortFmt = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
const hijriFmt = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura-nu-latn", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
const dateTimeFmt = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { timeZone: TZ, dateStyle: "medium", timeStyle: "short" });

/** مثال: «4:50 مساءً»، و«1:30 ليلًا» لما بين منتصف الليل والفجر. */
export function formatTimeAr(at: Date): string {
  const s = timeFmt.format(at);
  if (s.includes("ص")) return riyadhMinutes(at) < 4 * 60 ? s.replace("ص", "ليلًا") : s.replace("ص", "صباحًا");
  return s.replace("م", "مساءً");
}
export function formatMinutesAr(minutes: number, day = "2026-01-04"): string {
  return formatTimeAr(riyadhToDate(day, minutes));
}
function dayToUtcNoon(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}
/** مثال: «الأحد، 6 ديسمبر 2026» */
const hijriShortFmt = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura-nu-latn", { timeZone: "UTC", day: "numeric", month: "long" });
/** هجري بتقويم أم القرى، مثال: «19 جمادى الآخرة 1448 هـ» (نزيل لاحقة «هـ» المكررة إن أضافها المتصفح). */
export function formatHijriAr(day: string): string { return `${hijriFmt.format(dayToUtcNoon(day)).replace(/\s*هـ$/, "")} هـ`; }
export function formatHijriShortAr(day: string): string { return hijriShortFmt.format(dayToUtcNoon(day)); }
/** ميلادي فقط: «الأحد، 29 نوفمبر 2026» */
export function formatGregorianAr(day: string): string { return dayFmt.format(dayToUtcNoon(day)); }
/** اليوم + الميلادي + الهجري: «الأحد، 29 نوفمبر 2026 م — 19 جمادى الآخرة 1448 هـ» */
export function formatDayAr(day: string): string { return `${dayFmt.format(dayToUtcNoon(day))} م — ${formatHijriAr(day)}`; }
/** مختصر: «الأحد، 29 نوفمبر — 19 جمادى الآخرة» */
export function formatDayShortAr(day: string): string { return `${dayShortFmt.format(dayToUtcNoon(day))} — ${formatHijriShortAr(day)}`; }
export function formatDateTimeAr(at: Date): string { return dateTimeFmt.format(at); }
/** مثال: «السبت، 28 نوفمبر — 5:16 مساءً» (للعملاء والمهل). */
export function formatWhenAr(at: Date): string { return `${formatDayShortAr(riyadhDay(at))}، الساعة ${formatTimeAr(at)}`; }

/** رقم الشهر الهجري (تقويم أم القرى) — 9 = رمضان. */
export function hijriMonth(day: string): number {
  const f = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", { timeZone: "UTC", month: "numeric" });
  return Number(f.formatToParts(dayToUtcNoon(day)).find((p) => p.type === "month")?.value);
}

export function formatSar(halalas: number): string {
  const sar = halalas / 100;
  return `${Number.isInteger(sar) ? sar : sar.toFixed(2)} ريال`;
}

export const WEEKDAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
