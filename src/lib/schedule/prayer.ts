import { CalculationMethod, Coordinates, PrayerTimes, Rounding } from "adhan";
import { hijriMonth, riyadhMinutes } from "@/lib/time";
import type { PrayerName } from "./types";

/**
 * مواقيت الصلاة بطريقة أم القرى، تُحسب لكل تاريخ على حدة (لا أوقات ثابتة).
 * طريقة أم القرى: الفجر 18.5°، العشاء = المغرب + 90 دقيقة (وفي رمضان + 120 دقيقة)، والعصر على المذهب الجمهوري (ظل المثل).
 * مكتبة adhan تطبّق 90 دقيقة؛ نضيف فرق رمضان حسب الإعداد.
 * ملاحظة: الحساب الفلكي قد يختلف بدقيقة أو دقيقتين عن التقويم المنشور؛ لذلك نترك هوامش حجب قابلة للضبط.
 */
/**
 * هل مساء هذا التاريخ ليلة من ليالي رمضان (تُصلّى فيها التراويح)؟
 * ليلة رمضان تبدأ بمغرب اليوم السابق لليوم الهجري، فالمساء D ليلة رمضان إذا كان اليوم التالي D+1 من رمضان (تقويم أم القرى).
 * يمكن تجاوز ذلك يدويًا من الإعدادات عند اختلاف الإعلان الرسمي.
 */
export function isRamadanNightByCalendar(day: string): boolean {
  const [y, m, d] = day.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  return hijriMonth(next) === 9;
}

export function prayerTimesFor(day: string, lat: number, lng: number, ramadanIshaExtra: number, ramadanNight = isRamadanNightByCalendar(day)) {
  const [y, m, d] = day.split("-").map(Number);
  const params = CalculationMethod.UmmAlQura();
  params.rounding = Rounding.Up;
  // adhan يستخدم مكونات التاريخ المحلي (السنة/الشهر/اليوم) فقط لتحديد اليوم.
  const pt = new PrayerTimes(new Coordinates(lat, lng), new Date(y, m - 1, d, 12), params);
  const isRamadan = ramadanNight;
  const out: Record<PrayerName, number> = {
    fajr: riyadhMinutes(pt.fajr),
    dhuhr: riyadhMinutes(pt.dhuhr),
    asr: riyadhMinutes(pt.asr),
    maghrib: riyadhMinutes(pt.maghrib),
    isha: riyadhMinutes(pt.isha) + (isRamadan ? ramadanIshaExtra : 0),
  };
  return { times: out, isRamadan };
}
