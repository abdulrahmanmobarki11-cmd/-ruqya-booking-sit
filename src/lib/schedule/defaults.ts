import type { ScheduleConfig } from "./types";

/**
 * الإعداد الافتراضي — 5 + 6 + 15 = 26 حالة (حسب طلب صاحب الخدمة).
 * ملاحظة مهمة: بداية «فترة العصر» 4:40 م ثابتة لتتسع 5 حالات قبل حجب المغرب حتى في أقصر أيام الشتاء
 * (عند 4:50 م لا تتسع إلا 4 حالات في نحو 40 يومًا شتاءً). العصر في جدة يسبق 4:40 م وينتهي حجبه قبلها طوال العام.
 * يمكن للمنسق تغييره إلى «بعد صلاة العصر بكذا دقيقة» أو غيره من لوحة المنسق.
 */
export const DEFAULT_SCHEDULE: ScheduleConfig = {
  city: { name: "جدة", latitude: 21.4858, longitude: 39.1925 },
  workWeekdays: [0, 1, 2, 3],
  windowStart: "16:40",
  // الأولوية لاكتمال العدد (5 + 6 + 15): تمتد النهاية حسب الحاجة — أقصاها نحو 11:40 م في أواخر يونيو.
  windowEnd: "23:59",
  slotMinutes: 10,
  dailyLimit: 26,
  prayerBlocks: {
    asr: { before: 5, after: 25 },
    maghrib: { before: 5, after: 20 },
    // صفر قبل أذان العشاء: الحالة السادسة في المغرب تنتهي عند الأذان، فتكتمل 6 حالات حتى في أقصر أيام الشتاء
    isha: { before: 0, after: 20 },
  },
  ramadanIshaExtraMinutes: 30,
  // رمضان: من بعد التراويح إلى 2 ليلًا. مدة «العشاء + التراويح» افتراضية وتحتاج تأكيدًا حسب المسجد.
  ramadan: {
    enabled: true,
    label: "بعد التراويح",
    startAfterIshaMinutes: 90,
    endTime: "02:00",
    capacity: 26,
    firstNight: null,
    lastNight: null,
  },
  periods: [
    {
      key: "asr", label: "فترة العصر", capacity: 5,
      start: { type: "fixed", time: "16:40" },
      end: { type: "prayer", prayer: "maghrib", edge: "blockStart", offsetMinutes: 0 },
    },
    {
      key: "maghrib", label: "فترة المغرب", capacity: 6,
      // أول حالة 6:10 م، ولا تبدأ قبل انتهاء صلاة المغرب (يتأخر تلقائيًا حين يتأخر المغرب)
      start: { type: "prayer", prayer: "maghrib", edge: "blockEnd", offsetMinutes: 0, notBefore: "18:10" },
      end: { type: "prayer", prayer: "isha", edge: "blockStart", offsetMinutes: 0 },
    },
    {
      key: "isha", label: "بعد العشاء", capacity: 15,
      // أول حالة 8:10 م، ولا تبدأ قبل انتهاء صلاة العشاء
      start: { type: "prayer", prayer: "isha", edge: "blockEnd", offsetMinutes: 0, notBefore: "20:10" },
      end: { type: "fixed", time: "23:59" },
    },
  ],
  breaks: [],
  minLeadMinutes: 60,
};
