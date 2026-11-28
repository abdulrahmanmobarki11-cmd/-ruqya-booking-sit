import "server-only";
import { rangeStats, upcomingOpenness } from "./stats";
import { db } from "@/lib/db";
import { getSetting } from "@/lib/settings";
import { generateDaySchedule } from "@/lib/schedule/generate";
import { addDays, riyadhDay } from "@/lib/time";

export interface Suggestion { title: string; problem: string; evidence: string; proposal: string; expected_impact: string; risks: string }

/** قواعد ثابتة قابلة للتفسير لرصد فرص التحسين من المؤشرات المجمّعة (بلا ذكاء اصطناعي). */
export async function ruleBasedSuggestions(): Promise<Suggestion[]> {
  const today = riyadhDay();
  const s = await rangeStats(addDays(today, -29), today);
  const cfg = await getSetting("schedule");
  const out: Suggestion[] = [];

  if (s.paymentAttempts >= 10 && (s.paymentFailureRate ?? 0) > 0.3) {
    out.push({
      title: "ارتفاع نسبة الدفعات غير المكتملة",
      problem: "نسبة كبيرة من محاولات الحجز لا يكتمل دفعها.",
      evidence: `${s.paymentFailures} من ${s.paymentAttempts} محاولة خلال 30 يومًا (${Math.round((s.paymentFailureRate ?? 0) * 100)}%).`,
      proposal: "مراجعة رسائل الخطأ في صفحة الدفع مع المزوّد، والتحقق من دعم مدى وApple Pay، وتجربة رفع مهلة الحجز المؤقت قليلًا.",
      expected_impact: "تقليل المواعيد المحجوزة مؤقتًا دون دفع وزيادة الحجوزات المكتملة (تقدير).",
      risks: "رفع المهلة يحجز المواعيد مدة أطول عن عملاء آخرين.",
    });
  }
  if (s.bookings >= 10 && s.noShows / Math.max(1, s.bookings) > 0.1) {
    out.push({
      title: "نسبة عدم حضور ملحوظة",
      problem: "عدد من العملاء لا يحضرون مواعيدهم.",
      evidence: `${s.noShows} حالة عدم حضور من ${s.bookings} حجزًا خلال 30 يومًا.`,
      proposal: "تفعيل رسائل التذكير الآلية عبر واتساب أو إضافة تذكير ثانٍ قبل الموعد بساعتين (بعد اعتماد القالب).",
      expected_impact: "خفض عدم الحضور (تقدير، يحتاج قياسًا بعد التطبيق).",
      risks: "يتطلب تفعيل واتساب وتكلفة رسائل محتملة.",
    });
  }
  const open = await db.selectFrom("open_days").select("day").where("day", ">=", today).limit(30).execute();
  const shortDays = open.filter((o) => generateDaySchedule(o.day, cfg).slots.length < cfg.dailyLimit);
  if (shortDays.length > 0) {
    out.push({
      title: "أيام مفتوحة لا تستوعب الحد اليومي",
      problem: `بسبب أوقات الصلاة ونافذة العمل لا يمكن توفير ${cfg.dailyLimit} حالة في بعض الأيام.`,
      evidence: `${shortDays.length} يومًا مفتوحًا قادمًا فيها أقل من ${cfg.dailyLimit} موعدًا.`,
      proposal: "مراجعة هوامش حجب الصلاة أو حدود الفترات، أو قبول العدد الأقل في تلك الأيام بوعي، من صفحة إعدادات الجدول (مع المعاينة).",
      expected_impact: "وضوح أكبر في السعة الفعلية أو زيادة طفيفة فيها.",
      risks: "تقليص هوامش الصلاة قد يسبب ازدحامًا أو تأخيرًا.",
    });
  }
  const openness = await upcomingOpenness(14);
  if (openness.openCount === 0) {
    out.push({
      title: "لا توجد أيام مفتوحة خلال الأسبوعين القادمين",
      problem: "العملاء لا يجدون أي موعد متاح.",
      evidence: `0 أيام مفتوحة، و${openness.unopenedWorkdays.length} يوم عمل معتاد غير مفتوح.`,
      proposal: "فتح الأيام المناسبة من صفحة التقويم، أو نشر إعلان يوضح موعد الاستئناف.",
      expected_impact: "تمكين الحجز وتقليل الاستفسارات.",
      risks: "لا شيء يُذكر.",
    });
  }
  const periodsSorted = cfg.periods.map((p) => ({ p, ratio: (s.byPeriod[p.key] ?? 0) / Math.max(1, p.capacity * s.openDays) }));
  const top = periodsSorted.sort((a, b) => b.ratio - a.ratio)[0];
  if (s.bookings >= 20 && top && top.ratio > 0.9) {
    out.push({
      title: `امتلاء ${top.p.label} باستمرار`,
      problem: "إحدى الفترات تمتلئ أكثر من غيرها.",
      evidence: `إشغال ${top.p.label} نحو ${Math.round(top.ratio * 100)}% خلال 30 يومًا.`,
      proposal: "دراسة نقل جزء من السعة إليها من فترة أقل طلبًا (يتطلب تغيير التوزيع 4/6/16 باعتماد المدير).",
      expected_impact: "تقليل الطلب غير الملبّى (تقدير).",
      risks: "تغيير التوزيع المعتمد؛ لا يُطبق إلا بقرار صريح.",
    });
  }
  return out;
}
