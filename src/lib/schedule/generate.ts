import { formatHHMM, parseHHMM } from "@/lib/time";
import { prayerTimesFor } from "./prayer";
import { PRAYER_LABELS, type Anchor, type DaySchedule, type GeneratedSlot, type Interval, type ScheduleConfig } from "./types";

/**
 * يولّد جدول يوم واحد (دالة نقية — لا تعتمد على قاعدة البيانات):
 * 1. يحسب مواقيت الصلاة لهذا التاريخ.
 * 2. يحدّد فترات الحجب (الصلوات + الاستراحات).
 * 3. لكل فترة: يضع مواعيد متتالية بمدة الجلسة من بدايتها، ويتخطى أي موعد يتقاطع مع حجب،
 *    ولا يتجاوز نهاية الفترة ولا نافذة العمل (4:50 م – 10:30 م افتراضيًا)، حتى يبلغ سعة الفترة.
 * 4. إن تعذّر بلوغ السعة يضيف تنبيهًا للمدير — ولا يمدّد الوقت تلقائيًا.
 */
export function generateDaySchedule(day: string, cfg: ScheduleConfig): DaySchedule {
  const { times, isRamadan } = prayerTimesFor(day, cfg.city.latitude, cfg.city.longitude, cfg.ramadanIshaExtraMinutes);
  const warnings: string[] = [];
  const windowStart = parseHHMM(cfg.windowStart);
  const windowEnd = parseHHMM(cfg.windowEnd);
  const dur = cfg.slotMinutes;

  const blocks: Interval[] = [];
  for (const p of ["asr", "maghrib", "isha"] as const) {
    const b = cfg.prayerBlocks[p];
    blocks.push({ start: times[p] - b.before, end: times[p] + b.after, label: `صلاة ${PRAYER_LABELS[p]}`, kind: "prayer" });
  }
  for (const br of cfg.breaks) {
    blocks.push({ start: parseHHMM(br.start), end: parseHHMM(br.end), label: br.label || "استراحة", kind: "break" });
  }
  blocks.sort((a, b) => a.start - b.start);

  const resolve = (a: Anchor): number => {
    if (a.type === "fixed") return parseHHMM(a.time);
    const adhan = times[a.prayer];
    const pb = a.prayer === "asr" || a.prayer === "maghrib" || a.prayer === "isha" ? cfg.prayerBlocks[a.prayer] : { before: 0, after: 0 };
    const base = a.edge === "adhan" ? adhan : a.edge === "blockStart" ? adhan - pb.before : adhan + pb.after;
    return base + (a.offsetMinutes || 0);
  };

  const slots: GeneratedSlot[] = [];
  const periods: DaySchedule["periods"] = [];
  let lastEnd = -Infinity;
  let total = 0;

  for (const p of cfg.periods) {
    const pStart = Math.max(resolve(p.start), windowStart, lastEnd);
    const pEnd = Math.min(resolve(p.end), windowEnd);
    let cursor = pStart;
    let count = 0;
    while (count < p.capacity && total < cfg.dailyLimit) {
      const end = cursor + dur;
      if (end > pEnd) break;
      const hit = blocks.find((b) => cursor < b.end && end > b.start);
      if (hit) { cursor = hit.end; continue; }
      slots.push({ start: cursor, end, periodKey: p.key });
      cursor = end; count++; total++;
    }
    if (count > 0) lastEnd = cursor;
    periods.push({ key: p.key, label: p.label, capacity: p.capacity, start: pStart, end: Math.max(pEnd, pStart), generated: count });
    if (count < p.capacity) {
      warnings.push(
        `${p.label}: أمكن توفير ${count} من ${p.capacity} مواعيد فقط ` +
        `(المتاح من ${formatHHMM(pStart)} إلى ${formatHHMM(Math.max(pEnd, pStart))} بعد استبعاد أوقات الصلاة والاستراحات ونافذة العمل).`,
      );
    }
  }

  const capacitySum = cfg.periods.reduce((s, p) => s + p.capacity, 0);
  if (capacitySum !== cfg.dailyLimit) {
    warnings.push(`مجموع سعات الفترات (${capacitySum}) لا يساوي الحد اليومي (${cfg.dailyLimit}).`);
  }
  return { day, prayers: times, isRamadan, blocks, periods, slots, warnings };
}

/** تحقق من صحة الإعداد قبل حفظه. يعيد قائمة أخطاء (فارغة = صالح). */
export function validateScheduleConfig(cfg: ScheduleConfig): string[] {
  const errs: string[] = [];
  try {
    const ws = parseHHMM(cfg.windowStart), we = parseHHMM(cfg.windowEnd);
    if (we <= ws) errs.push("نهاية ساعات العمل يجب أن تكون بعد بدايتها.");
  } catch (e) { errs.push((e as Error).message); }
  if (!Number.isInteger(cfg.slotMinutes) || cfg.slotMinutes < 5 || cfg.slotMinutes > 120) errs.push("مدة الجلسة يجب أن تكون بين 5 و120 دقيقة.");
  if (!Number.isInteger(cfg.dailyLimit) || cfg.dailyLimit < 1 || cfg.dailyLimit > 200) errs.push("الحد اليومي غير صالح.");
  if (!cfg.workWeekdays.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) errs.push("أيام العمل غير صالحة.");
  if (cfg.periods.length === 0) errs.push("يجب تعريف فترة واحدة على الأقل.");
  const keys = new Set<string>();
  for (const p of cfg.periods) {
    if (!/^[a-z0-9_-]{1,20}$/.test(p.key)) errs.push(`مفتاح فترة غير صالح: ${p.key}`);
    if (keys.has(p.key)) errs.push(`مفتاح فترة مكرر: ${p.key}`);
    keys.add(p.key);
    if (!Number.isInteger(p.capacity) || p.capacity < 0) errs.push(`سعة غير صالحة في ${p.label}`);
    for (const a of [p.start, p.end]) {
      if (a.type === "fixed") { try { parseHHMM(a.time); } catch (e) { errs.push((e as Error).message); } }
    }
  }
  const sum = cfg.periods.reduce((s, p) => s + p.capacity, 0);
  if (sum !== cfg.dailyLimit) errs.push(`مجموع سعات الفترات (${sum}) يجب أن يساوي الحد اليومي (${cfg.dailyLimit}). عدّل الحد اليومي صراحة إن أردت تغييره.`);
  for (const b of cfg.breaks) {
    try { if (parseHHMM(b.end) <= parseHHMM(b.start)) errs.push(`استراحة غير صالحة: ${b.label}`); } catch (e) { errs.push((e as Error).message); }
  }
  if (Math.abs(cfg.city.latitude) > 90 || Math.abs(cfg.city.longitude) > 180) errs.push("إحداثيات المدينة غير صالحة.");
  return errs;
}
