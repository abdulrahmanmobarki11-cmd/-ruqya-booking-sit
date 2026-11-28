export type PrayerName = "fajr" | "dhuhr" | "asr" | "maghrib" | "isha";
export const PRAYER_LABELS: Record<PrayerName, string> = {
  fajr: "الفجر", dhuhr: "الظهر", asr: "العصر", maghrib: "المغرب", isha: "العشاء",
};

/**
 * نقطة زمنية تحدّد بداية فترة أو نهايتها:
 * - fixed: وقت ثابت بتوقيت الرياض.
 * - prayer: مرتبطة بصلاة. edge = adhan (وقت الأذان) | blockStart (بداية حجب الصلاة) | blockEnd (نهاية حجب الصلاة)، مع إزاحة بالدقائق.
 */
export type Anchor =
  | { type: "fixed"; time: string }
  | { type: "prayer"; prayer: PrayerName; edge: "adhan" | "blockStart" | "blockEnd"; offsetMinutes: number };

export interface PeriodConfig {
  key: string;
  label: string;
  capacity: number;
  start: Anchor;
  end: Anchor;
}

export interface PrayerBlock {
  /** دقائق تُحجب قبل الأذان */
  before: number;
  /** دقائق تُحجب بعد الأذان (الإقامة + الصلاة) */
  after: number;
}

export interface ScheduleConfig {
  city: { name: string; latitude: number; longitude: number };
  /** 0 = الأحد … 6 = السبت */
  workWeekdays: number[];
  windowStart: string;
  windowEnd: string;
  slotMinutes: number;
  dailyLimit: number;
  /** حجب الصلوات التي قد تقع داخل نافذة العمل */
  prayerBlocks: Record<"asr" | "maghrib" | "isha", PrayerBlock>;
  /** دقائق تُضاف إلى العشاء في رمضان (أم القرى: 120 دقيقة بعد المغرب بدل 90) */
  ramadanIshaExtraMinutes: number;
  periods: PeriodConfig[];
  /** استراحات ثابتة اختيارية */
  breaks: { start: string; end: string; label: string }[];
  /** أقل مدة (بالدقائق) بين الآن وبداية الموعد ليُسمح بحجزه */
  minLeadMinutes: number;
}

export interface Interval { start: number; end: number; label: string; kind: "prayer" | "break" }

export interface GeneratedSlot {
  start: number;  // دقائق منذ منتصف الليل (الرياض)
  end: number;
  periodKey: string;
}

export interface DaySchedule {
  day: string;
  prayers: Record<PrayerName, number>;
  isRamadan: boolean;
  blocks: Interval[];
  periods: { key: string; label: string; capacity: number; start: number; end: number; generated: number }[];
  slots: GeneratedSlot[];
  warnings: string[];
}
