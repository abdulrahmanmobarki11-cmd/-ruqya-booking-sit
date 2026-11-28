import "server-only";
import { db } from "@/lib/db";
import type { CurrentUser } from "@/lib/auth/session";
import type { Permission } from "@/lib/auth/permissions";
import { daySummary, pendingCounts, rangeStats, upcomingOpenness } from "@/lib/admin/stats";
import { getSetting } from "@/lib/settings";
import { generateDaySchedule } from "@/lib/schedule/generate";
import { addDays, formatHHMM, isValidDay, riyadhDay } from "@/lib/time";
import { sql } from "kysely";

/**
 * أدوات المساعد: قراءة فقط، وبيانات مجمّعة أو منزوعة الهوية (لا أسماء، لا أرقام جوال، لا أسرار، لا بيانات بطاقات).
 * كل أداة تتطلب صلاحية، فيُطبَّق على المساعد ما يُطبَّق على المستخدم.
 */
export interface AiTool {
  name: string;
  description: string;
  perm: Permission;
  input_schema: { type: "object"; properties: Record<string, unknown>; required: string[]; additionalProperties: false };
  run(input: Record<string, unknown>, user: CurrentUser): Promise<unknown>;
}

const day = (v: unknown) => (typeof v === "string" && isValidDay(v) ? v : riyadhDay());

const HELP: Record<string, string> = {
  open_days: "لفتح أيام للحجز: «التقويم وفتح الأيام» ← حدّد الأيام ← «فتح الأيام المحددة للحجز». الأيام غير المفتوحة تظهر للعميل «إجازة».",
  vacations: "الإجازات: «الإجازات والإعلانات» ← أضف تاريخًا أو نطاقًا، واختياريًا إعلانًا يُخفى تلقائيًا. يوم الاستئناف يُحسب من الأيام المفتوحة فعلًا.",
  requests: "طلبات التأجيل/الاسترداد: تُسجَّل من صفحة الحجز ← «تسجيل طلب من العميل»، ثم تُقرَّر من «طلبات التأجيل والاسترداد». الاسترداد الفعلي من «المدفوعات» بصلاحية خاصة.",
  schedule: "الجدول: «إعدادات الجدول والسعر» ← عدّل الفترات وهوامش الصلاة، واستخدم «معاينة الأثر دون حفظ» أولًا. الحجوزات المؤكدة لا تُنقل تلقائيًا.",
  content: "المحتوى: «محتوى الموقع» ← احفظ المسودة ← عاينها ← انشرها (المدير).",
  payments: "المدفوعات: لا يتأكد الحجز إلا بإشعار موثق من المزوّد أو مطابقة مباشرة معه. زر «مطابقة مع المزوّد» يعيد الاستعلام.",
};

export const AI_TOOLS: AiTool[] = [
  {
    name: "get_day_summary", perm: "dashboard.view",
    description: "ملخص يوم واحد: هل هو مفتوح، السعة، عدد المحجوز والمتاح، الحجوزات حسب الحالة، وتنبيهات الجدول. بلا بيانات شخصية.",
    input_schema: { type: "object", properties: { date: { type: "string", description: "YYYY-MM-DD بتوقيت الرياض" } }, required: ["date"], additionalProperties: false },
    run: async (i) => daySummary(day(i.date)),
  },
  {
    name: "get_range_stats", perm: "reports.view",
    description: "مؤشرات مجمّعة لفترة: الحجوزات، الإشغال، الإلغاءات، عدم الحضور، الطلبات، المدفوع والمسترد، فشل الدفع، والتوزيع حسب الفترة واليوم.",
    input_schema: { type: "object", properties: { from: { type: "string" }, to: { type: "string" } }, required: ["from", "to"], additionalProperties: false },
    run: async (i) => {
      const from = day(i.from), to = day(i.to);
      if (to < from || (Date.parse(to) - Date.parse(from)) / 86400000 > 400) return { error: "نطاق غير صالح (الحد 400 يوم)" };
      return rangeStats(from, to);
    },
  },
  {
    name: "get_pending_items", perm: "dashboard.view",
    description: "العناصر المعلقة: طلبات بانتظار القرار، حجوزات تحتاج مراجعة، حجوزات مؤقتة، استردادات قيد التنفيذ، وأيام عمل غير مفتوحة خلال 14 يومًا.",
    input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
    run: async () => ({ ...(await pendingCounts()), ...(await upcomingOpenness(14)) }),
  },
  {
    name: "get_upcoming_days", perm: "dashboard.view",
    description: "قائمة الأيام القادمة (حتى 30 يومًا) مع حالة الفتح وعدد المحجوز والمتاح — لمعرفة الأيام الممتلئة.",
    input_schema: { type: "object", properties: { days: { type: "integer", minimum: 1, maximum: 30 } }, required: ["days"], additionalProperties: false },
    run: async (i) => {
      const n = Math.min(30, Math.max(1, Number(i.days) || 7));
      const t = riyadhDay(); const out = [];
      for (let k = 0; k < n; k++) { const s = await daySummary(addDays(t, k)); out.push({ day: s.day, isOpen: s.isOpen, vacation: s.vacation, booked: s.booked, available: s.available, capacity: s.capacity }); }
      return out;
    },
  },
  {
    name: "get_schedule_for_date", perm: "dashboard.view",
    description: "مواقيت الصلاة (أم القرى) والفترات والمواعيد المولّدة وتنبيهات تعذّر توفير العدد ليوم معيّن، حسب الإعدادات الحالية.",
    input_schema: { type: "object", properties: { date: { type: "string" } }, required: ["date"], additionalProperties: false },
    run: async (i) => {
      const cfg = await getSetting("schedule");
      const s = generateDaySchedule(day(i.date), cfg);
      return {
        day: s.day, isRamadan: s.isRamadan, prayers: Object.fromEntries(Object.entries(s.prayers).map(([k, v]) => [k, formatHHMM(v)])),
        periods: s.periods.map((p) => ({ ...p, start: formatHHMM(p.start), end: formatHHMM(p.end) })), slotCount: s.slots.length,
        dailyLimit: cfg.dailyLimit, warnings: s.warnings,
      };
    },
  },
  {
    name: "get_payment_health", perm: "payments.view",
    description: "صحة الدفع خلال آخر N يومًا: محاولات، فاشلة، منتهية المهلة، إشعارات مرفوضة التوقيع، أخطاء المطابقة. بلا أسرار ولا بيانات بطاقات.",
    input_schema: { type: "object", properties: { days: { type: "integer", minimum: 1, maximum: 90 } }, required: ["days"], additionalProperties: false },
    run: async (i) => {
      const d = Math.min(90, Math.max(1, Number(i.days) || 7));
      const r = await sql<Record<string, string>>`SELECT
        (SELECT count(*) FROM payments WHERE created_at > now() - make_interval(days => ${d}))::text AS attempts,
        (SELECT count(*) FROM payments WHERE status = 'failed' AND created_at > now() - make_interval(days => ${d}))::text AS failed,
        (SELECT count(*) FROM bookings WHERE cancel_reason = 'hold_expired' AND created_at > now() - make_interval(days => ${d}))::text AS hold_expired,
        (SELECT count(*) FROM bookings WHERE cancel_reason = 'payment_init_failed' AND created_at > now() - make_interval(days => ${d}))::text AS gateway_unreachable,
        (SELECT count(*) FROM payment_events WHERE NOT authentic AND received_at > now() - make_interval(days => ${d}))::text AS rejected_webhooks,
        (SELECT count(*) FROM payment_events WHERE outcome = 'sync_error' AND received_at > now() - make_interval(days => ${d}))::text AS sync_errors`.execute(db);
      return { days: d, ...r.rows[0], provider: process.env.PAYMENT_PROVIDER ?? "mock" };
    },
  },
  {
    name: "get_admin_help", perm: "dashboard.view",
    description: "شرح طريقة استخدام لوحة الإدارة. المواضيع: open_days, vacations, requests, schedule, content, payments.",
    input_schema: { type: "object", properties: { topic: { type: "string", enum: Object.keys(HELP) } }, required: ["topic"], additionalProperties: false },
    run: async (i) => ({ help: HELP[String(i.topic)] ?? "موضوع غير معروف" }),
  },
  {
    name: "propose_improvement", perm: "improvements.manage",
    description: "اعرض على المستخدم اقتراح تحسين منظّمًا ليقرر هو حفظه في «سجل فرص التحسين». لا يحفظ شيئًا ولا يغيّر أي إعداد.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" }, problem: { type: "string" }, evidence: { type: "string" }, proposal: { type: "string" },
        expected_impact: { type: "string" }, risks: { type: "string" },
      },
      required: ["title", "problem", "evidence", "proposal", "expected_impact", "risks"], additionalProperties: false,
    },
    run: async (i) => ({ shownToUser: true, note: "عُرض الاقتراح على المستخدم؛ الحفظ قراره هو.", proposal: i }),
  },
];

export function toolsFor(user: CurrentUser) {
  return AI_TOOLS.filter((t) => user.permissions.has(t.perm));
}
