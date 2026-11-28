import "server-only";
import { sql } from "kysely";
import { db } from "@/lib/db";
import { getDaySlots } from "@/lib/booking/availability";
import { SLOT_OCCUPYING } from "@/lib/booking/statuses";
import { getSetting } from "@/lib/settings";
import { addDays, riyadhDay, riyadhToDate } from "@/lib/time";

/** إحصاءات مجمّعة فقط — لا أسماء ولا أرقام جوال. تُستخدم في الرئيسية والتقارير والمساعد الذكي. */

export async function daySummary(day: string) {
  const cfg = await getSetting("schedule");
  const open = await db.selectFrom("open_days").select("day").where("day", "=", day).executeTakeFirst();
  const vac = await db.selectFrom("vacations").select("title").where("start_date", "<=", day).where("end_date", ">=", day).executeTakeFirst();
  const { slots, schedule } = await getDaySlots(day, { cfg, now: new Date(0) });
  const counts = await db.selectFrom("bookings").select(["status", (eb) => eb.fn.countAll<string>().as("n")])
    .where("day", "=", day).groupBy("status").execute();
  const byStatus = Object.fromEntries(counts.map((c) => [c.status, Number(c.n)]));
  const occupied = SLOT_OCCUPYING.reduce((s, k) => s + (byStatus[k] ?? 0), 0);
  return {
    day, isOpen: Boolean(open) && !vac, vacation: vac?.title ?? null,
    capacity: slots.length, booked: occupied, available: slots.filter((s) => s.state === "available").length,
    closed: slots.filter((s) => s.state === "closed").length, byStatus, warnings: schedule.warnings,
  };
}

const ABANDON = ["hold_expired", "payment_failed", "payment_init_failed"];

export async function rangeStats(from: string, to: string) {
  const rows = await db.selectFrom("bookings")
    .select(["status", "payment_status", "period_key", "day", "price_halalas", "cancel_reason"])
    .where("day", ">=", from).where("day", "<=", to).where("is_demo", "=", false).execute();
  const payments = await db.selectFrom("payments").innerJoin("bookings", "bookings.id", "payments.booking_id")
    .select(["payments.status", "payments.amount_halalas", "payments.refunded_halalas"])
    // المبالغ تُحسب حسب تاريخ عملية الدفع (لا تاريخ الموعد)
    .where("payments.created_at", ">=", riyadhToDate(from, 0)).where("payments.created_at", "<", riyadhToDate(addDays(to, 1), 0))
    .where("bookings.is_demo", "=", false).execute();
  const openDays = await db.selectFrom("open_days").select("day").where("day", ">=", from).where("day", "<=", to).execute();
  const cfg = await getSetting("schedule");

  const count = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).length;
  const occupying = rows.filter((r) => (SLOT_OCCUPYING as string[]).includes(r.status) && r.status !== "pending_payment");
  const byPeriod: Record<string, number> = {};
  for (const r of occupying) byPeriod[r.period_key] = (byPeriod[r.period_key] ?? 0) + 1;
  const byDay: Record<string, number> = {};
  for (const r of occupying) byDay[r.day] = (byDay[r.day] ?? 0) + 1;

  // السعة الفعلية للأيام المفتوحة (من المولّد، بعد استبعاد الصلوات)
  let capacity = 0;
  const { generateDaySchedule } = await import("@/lib/schedule/generate");
  for (const d of openDays) capacity += generateDaySchedule(d.day, cfg).slots.length;

  const paid = payments.filter((p) => ["paid", "refunded", "partially_refunded", "refund_pending"].includes(p.status));
  const paidTotal = paid.reduce((s, p) => s + p.amount_halalas, 0);
  const refundedTotal = payments.reduce((s, p) => s + p.refunded_halalas, 0);
  const attempts = payments.length;
  const failed = payments.filter((p) => p.status === "failed").length;

  const pr = (await sql<{ new_p: string; ret_p: string; disc: string; disc_n: string }>`
    WITH firsts AS (SELECT patient_id, min(day) AS first_day FROM bookings WHERE status = 'completed' AND patient_id IS NOT NULL AND is_demo = false GROUP BY patient_id),
    inrange AS (SELECT DISTINCT patient_id FROM bookings WHERE status = 'completed' AND day BETWEEN ${from} AND ${to} AND patient_id IS NOT NULL AND is_demo = false)
    SELECT
      (SELECT count(*) FROM inrange i JOIN firsts f USING (patient_id) WHERE f.first_day >= ${from})::text AS new_p,
      (SELECT count(*) FROM inrange i JOIN firsts f USING (patient_id) WHERE f.first_day < ${from})::text AS ret_p,
      (SELECT coalesce(sum(discount_halalas), 0) FROM bookings WHERE day BETWEEN ${from} AND ${to} AND status IN ('confirmed','completed') AND is_demo = false)::text AS disc,
      (SELECT count(*) FROM bookings WHERE day BETWEEN ${from} AND ${to} AND status IN ('confirmed','completed') AND discount_halalas > 0 AND is_demo = false)::text AS disc_n`.execute(db)).rows[0];

  return {
    newPatients: Number(pr.new_p), returningPatients: Number(pr.ret_p), discountTotalHalalas: Number(pr.disc), discountedBookings: Number(pr.disc_n),
    from, to, openDays: openDays.length, capacity,
    bookings: occupying.length,
    occupancy: capacity > 0 ? occupying.length / capacity : null,
    cancelled: count((r) => r.status === "cancelled" && !ABANDON.includes(r.cancel_reason ?? "")),
    abandoned: count((r) => r.status === "cancelled" && ABANDON.includes(r.cancel_reason ?? "")),
    rescheduleRequests: count((r) => r.status === "reschedule_requested"),
    refundRequests: count((r) => r.status === "refund_requested"),
    noShows: count((r) => r.status === "no_show"),
    completed: count((r) => r.status === "completed"),
    paidTotalHalalas: paidTotal, refundedTotalHalalas: refundedTotal,
    paymentAttempts: attempts, paymentFailures: failed, paymentFailureRate: attempts ? failed / attempts : null,
    byPeriod, byDay,
    sampleNote: occupying.length < 20 ? "عدد الحجوزات في هذه الفترة قليل، فالنسب المئوية تقريبية وقد لا تعكس النمط الحقيقي." : null,
  };
}

export async function pendingCounts() {
  const [requests, review, pendingPay, refundPending, overdue] = await Promise.all([
    db.selectFrom("customer_requests").select((eb) => eb.fn.countAll<string>().as("n")).where("status", "=", "pending").executeTakeFirstOrThrow(),
    db.selectFrom("bookings").select((eb) => eb.fn.countAll<string>().as("n")).where("needs_review", "=", true).executeTakeFirstOrThrow(),
    db.selectFrom("bookings").select((eb) => eb.fn.countAll<string>().as("n")).where("status", "=", "pending_payment").executeTakeFirstOrThrow(),
    db.selectFrom("payments").select((eb) => eb.fn.countAll<string>().as("n")).where("status", "=", "refund_pending").executeTakeFirstOrThrow(),
    db.selectFrom("bookings").select((eb) => eb.fn.countAll<string>().as("n")).where("status", "=", "pending_payment").where("payment_due_at", "<", new Date()).executeTakeFirstOrThrow(),
  ]);
  return { requests: Number(requests.n), needsReview: Number(review.n), pendingPayment: Number(pendingPay.n), refundPending: Number(refundPending.n), overdueUnpaid: Number(overdue.n) };
}

/** الأيام القادمة: مفتوحة أم لا، لتنبيه المنسق إن لم تُفتح أيام عمل. */
export async function upcomingOpenness(days = 14) {
  const today = riyadhDay();
  const cfg = await getSetting("schedule");
  const to = addDays(today, days - 1);
  const [open, vac] = await Promise.all([
    db.selectFrom("open_days").select("day").where("day", ">=", today).where("day", "<=", to).execute(),
    db.selectFrom("vacations").select(["start_date", "end_date", "title"]).where("end_date", ">=", today).where("start_date", "<=", to).execute(),
  ]);
  const openSet = new Set(open.map((o) => o.day));
  const unopenedWorkdays: string[] = [];
  for (let d = today; d <= to; d = addDays(d, 1)) {
    const [y, m, dd] = d.split("-").map(Number);
    const wd = new Date(Date.UTC(y, m - 1, dd)).getUTCDay();
    const inVac = vac.some((v) => d >= v.start_date && d <= v.end_date);
    if (cfg.workWeekdays.includes(wd) && !openSet.has(d) && !inVac) unopenedWorkdays.push(d);
  }
  return { openCount: openSet.size, unopenedWorkdays, vacations: vac };
}

export async function monthlyAiSpendUsd(): Promise<number> {
  const r = await sql<{ s: string | null }>`SELECT sum(cost_usd)::text AS s FROM ai_usage WHERE created_at >= date_trunc('month', now())`.execute(db);
  return Number(r.rows[0]?.s ?? 0);
}
