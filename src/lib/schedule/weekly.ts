import { generateDaySchedule } from "./generate";
import { PRAYER_LABELS, type ScheduleConfig } from "./types";
import { addDays, formatDayShortAr, formatMinutesAr, weekday } from "@/lib/time";

/** بداية الأسبوع (الأحد) لتاريخ معيّن. */
export function weekStartOf(day: string) { return addDays(day, -weekday(day)); }

export interface WeekDay {
  day: string;
  ramadan: boolean;
  prayers: { asr: number; maghrib: number; isha: number };
  periods: { key: string; label: string; first: number | null; count: number; capacity: number }[];
  lastEnd: number | null;
  total: number;
}

/** جدول أيام العمل في أسبوع، محسوبًا من مواقيت أم القرى لكل تاريخ. */
export function buildWeek(weekStart: string, cfg: ScheduleConfig): WeekDay[] {
  const out: WeekDay[] = [];
  for (let i = 0; i < 7; i++) {
    const day = addDays(weekStart, i);
    if (!cfg.workWeekdays.includes(weekday(day))) continue;
    const s = generateDaySchedule(day, cfg);
    out.push({
      day, ramadan: s.ramadanSchedule,
      prayers: { asr: s.prayers.asr, maghrib: s.prayers.maghrib, isha: s.prayers.isha },
      periods: s.periods.map((p) => {
        const sl = s.slots.filter((x) => x.periodKey === p.key);
        return { key: p.key, label: p.label, first: sl[0]?.start ?? null, count: sl.length, capacity: p.capacity };
      }),
      lastEnd: s.slots.at(-1)?.end ?? null,
      total: s.slots.length,
    });
  }
  return out;
}

const range = (vals: number[], day: string) => {
  const lo = Math.min(...vals), hi = Math.max(...vals);
  return lo === hi ? formatMinutesAr(lo, day) : `${formatMinutesAr(lo, day)} – ${formatMinutesAr(hi, day)}`;
};

export interface WeekDigest { hasChanges: boolean; summary: string; changes: string[]; days: WeekDay[]; prevDays: WeekDay[] }

/**
 * يقارن الأسبوع بالأسبوع السابق ويكتب ملخصًا عربيًا لكل تغيير:
 * مواقيت الأذان، وأول حالة في كل فترة، ووقت انتهاء آخر حالة، وعدد الحالات، وبداية/نهاية جدول رمضان.
 */
export function diffWeeks(weekStart: string, cur: WeekDay[], prev: WeekDay[]): WeekDigest {
  const changes: string[] = [];
  const ref = cur[0]?.day ?? weekStart;
  const sameDay = (d: WeekDay) => prev.find((p) => weekday(p.day) === weekday(d.day));

  for (const pr of ["asr", "maghrib", "isha"] as const) {
    const now = cur.map((d) => d.prayers[pr]), was = prev.map((d) => d.prayers[pr]);
    if (now.length && cur.some((d) => { const p = sameDay(d); return p && p.prayers[pr] !== d.prayers[pr]; })) {
      changes.push(`أذان ${PRAYER_LABELS[pr]}: ${range(now, ref)} (الأسبوع الماضي ${was.length ? range(was, ref) : "—"})`);
    }
  }
  const keys = [...new Set(cur.flatMap((d) => d.periods.map((p) => p.key)))];
  for (const k of keys) {
    const label = cur.flatMap((d) => d.periods).find((p) => p.key === k)!.label;
    const firsts = cur.map((d) => d.periods.find((p) => p.key === k)?.first).filter((v): v is number => v != null);
    const prevFirsts = prev.map((d) => d.periods.find((p) => p.key === k)?.first).filter((v): v is number => v != null);
    const moved = cur.some((d) => {
      const a = d.periods.find((p) => p.key === k)?.first, b = sameDay(d)?.periods.find((p) => p.key === k)?.first;
      return a != null && b != null && a !== b;
    });
    if (firsts.length && (moved || !prevFirsts.length)) {
      changes.push(`أول حالة في ${label}: ${range(firsts, ref)}${prevFirsts.length ? ` (كانت ${range(prevFirsts, ref)})` : ""}`);
    }
    const counts = cur.map((d) => d.periods.find((p) => p.key === k)?.count ?? 0);
    const cap = cur.flatMap((d) => d.periods).find((p) => p.key === k)!.capacity;
    if (counts.some((c) => c < cap)) changes.push(`تنبيه: ${label} لا تكتمل في بعض الأيام (${Math.min(...counts)} من ${cap}).`);
  }
  const ends = cur.map((d) => d.lastEnd).filter((v): v is number => v != null);
  const prevEnds = prev.map((d) => d.lastEnd).filter((v): v is number => v != null);
  if (ends.length && cur.some((d) => { const p = sameDay(d); return p && p.lastEnd !== d.lastEnd; })) {
    changes.push(`آخر حالة تنتهي: ${range(ends, ref)} (كانت ${prevEnds.length ? range(prevEnds, ref) : "—"})`);
  }
  const rNow = cur.some((d) => d.ramadan), rPrev = prev.some((d) => d.ramadan);
  if (rNow && !rPrev) changes.push("يبدأ جدول رمضان هذا الأسبوع: فترة واحدة بعد التراويح.");
  if (!rNow && rPrev) changes.push("انتهى جدول رمضان: عودة الفترات المعتادة.");

  const title = cur.length
    ? `مواقيت أسبوع ${formatDayShortAr(cur[0].day)} – ${formatDayShortAr(cur[cur.length - 1].day)}`
    : `أسبوع ${formatDayShortAr(weekStart)}`;
  const totals = [...new Set(cur.map((d) => d.total))];
  const summary = [
    title,
    ...(changes.length ? changes.map((c) => `• ${c}`) : ["• لا تغيير عن الأسبوع الماضي."]),
    `• عدد الحالات اليومي: ${totals.join(" / ")}`,
  ].join("\n");
  return { hasChanges: changes.length > 0, summary, changes, days: cur, prevDays: prev };
}
