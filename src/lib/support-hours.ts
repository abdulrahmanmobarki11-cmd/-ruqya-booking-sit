/**
 * ساعات خدمة العملاء على واتساب — للرد على الاستفسارات فقط.
 * منفصلة تمامًا عن جدول جلسات الرقية (الذي تحدده الأيام المفتوحة يدويًا ومواقيت أم القرى).
 * دوال نقية تعمل في الخادم والمتصفح.
 */
import type { Lang } from "@/lib/i18n/format";
import { riyadhMinutes, riyadhDay, weekday } from "@/lib/time";

export interface SupportHoursRule {
  /** 0 = الأحد … 6 = السبت */
  days: number[];
  from: string; // "HH:MM"
  to: string; // "HH:MM"
}

/** أيام الأسبوع التي لا تُفتح لحجوزات الرقية مطلقًا (السبت: لاستفسارات واتساب فقط). */
export const NON_BOOKING_WEEKDAYS: readonly number[] = [6];

/** عدد أسطر ساعات الدعم القابلة للتعديل في لوحة المنسق */
export const SUPPORT_RULE_SLOTS = 3;

export const DEFAULT_SUPPORT_HOURS: SupportHoursRule[] = [
  { days: [0, 1, 2, 3], from: "17:00", to: "23:00" },
  { days: [6], from: "17:00", to: "22:00" },
];

const DAYS = {
  ar: ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"],
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
};

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

export function isValidRule(r: SupportHoursRule) {
  return r.days.length > 0 && r.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    && HHMM.test(r.from) && HHMM.test(r.to) && toMin(r.from) < toMin(r.to);
}

/** «5:00 مساءً» / «5:00 PM» */
export function fmtClock(hhmm: string, lang: Lang) {
  const m = toMin(hhmm);
  const h = Math.floor(m / 60), mm = String(m % 60).padStart(2, "0");
  const h12 = h % 12 === 0 ? 12 : h % 12;
  if (lang === "en") return `${h12}:${mm} ${h < 12 ? "AM" : "PM"}`;
  return `${h12}:${mm} ${h < 12 ? "صباحًا" : "مساءً"}`;
}

/** «الأحد إلى الأربعاء» للأيام المتتالية، وإلا «الأحد، الثلاثاء». */
export function fmtDayList(days: number[], lang: Lang) {
  const s = [...new Set(days)].sort((a, b) => a - b);
  const names = DAYS[lang];
  const consecutive = s.length > 2 && s.every((d, i) => i === 0 || d === s[i - 1] + 1);
  if (consecutive) return lang === "en" ? `${names[s[0]]} to ${names[s.at(-1)!]}` : `${names[s[0]]} إلى ${names[s.at(-1)!]}`;
  return s.map((d) => names[d]).join(lang === "en" ? ", " : "، ");
}

/** سطر لكل قاعدة: «الأحد إلى الأربعاء: من 5:00 مساءً إلى 11:00 مساءً». */
export function describeSupportHours(rules: SupportHoursRule[], lang: Lang) {
  return rules.filter(isValidRule).map((r) => lang === "en"
    ? `${fmtDayList(r.days, lang)}: ${fmtClock(r.from, lang)} to ${fmtClock(r.to, lang)}`
    : `${fmtDayList(r.days, lang)}: من ${fmtClock(r.from, lang)} إلى ${fmtClock(r.to, lang)}`);
}

/** هل الوقت الحالي (بتوقيت الرياض) ضمن ساعات خدمة العملاء؟ */
export function isWithinSupportHours(rules: SupportHoursRule[], now = new Date()) {
  const wd = weekday(riyadhDay(now));
  const m = riyadhMinutes(now);
  return rules.filter(isValidRule).some((r) => r.days.includes(wd) && m >= toMin(r.from) && m < toMin(r.to));
}

/** أيام ساعات الدعم التي ليست أيام حجز (مثل السبت) — لتوضيح أنها للاستفسارات فقط. */
export function inquiryOnlyDays(rules: SupportHoursRule[]) {
  const all = new Set(rules.filter(isValidRule).flatMap((r) => r.days));
  return NON_BOOKING_WEEKDAYS.filter((d) => all.has(d));
}

export function inquiryOnlyNote(rules: SupportHoursRule[], lang: Lang) {
  const days = inquiryOnlyDays(rules);
  if (!days.length) return null;
  const names = fmtDayList(days, lang);
  if (lang === "en") return `${names} is for WhatsApp inquiries only; it is not a day for Ruqyah session bookings.`;
  return days.length === 1
    ? `يوم ${names} مخصص لاستفسارات واتساب، وليس يومًا لحجوزات جلسات الرقية.`
    : `أيام ${names} مخصصة لاستفسارات واتساب، وليست أيامًا لحجوزات جلسات الرقية.`;
}

export function isNonBookingDay(day: string) {
  return NON_BOOKING_WEEKDAYS.includes(weekday(day));
}
