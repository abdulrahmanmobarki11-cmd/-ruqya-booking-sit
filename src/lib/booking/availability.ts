import "server-only";
import { db } from "@/lib/db";
import { getSetting } from "@/lib/settings";
import { generateDaySchedule } from "@/lib/schedule/generate";
import type { ScheduleConfig } from "@/lib/schedule/types";
import { addDays, riyadhDay, riyadhToDate } from "@/lib/time";
import { isNonBookingDay } from "@/lib/support-hours";
import { SLOT_OCCUPYING } from "./statuses";

export type DayState = "open" | "full" | "vacation" | "past";

export interface SlotView {
  start: string; // ISO
  end: string;
  startMinutes: number;
  periodKey: string;
  state: "available" | "booked" | "held" | "closed" | "past";
}

/** يحرّر الحجوزات المؤقتة المنتهية (يُستدعى قبل حساب التوفر وقبل إنشاء حجز — لا يعتمد على مهام دورية). */
export async function releaseExpiredHolds(): Promise<number> {
  const expired = await db.updateTable("bookings")
    .set({ status: "cancelled", cancelled_at: new Date(), payment_status: "failed", cancel_reason: "hold_expired", updated_at: new Date() })
    .where("status", "=", "pending_payment")
    .where("hold_expires_at", "<", new Date())
    .returning(["id"])
    .execute();
  if (expired.length) {
    await db.insertInto("booking_events").values(expired.map((b) => ({
      booking_id: b.id, type: "hold_expired", from_status: "pending_payment", to_status: "cancelled",
      actor_type: "system" as const, note: "انتهت مهلة الدفع وأُعيد الموعد إلى المواعيد المتاحة",
    }))).execute();
    await db.updateTable("payments").set({ status: "failed", provider_status: "expired_locally", updated_at: new Date() })
      .where("booking_id", "in", expired.map((b) => b.id)).where("status", "=", "pending").execute();
  }
  return expired.length;
}

interface DayContext {
  openDays: Set<string>;
  vacations: { start_date: string; end_date: string }[];
}

async function loadDayContext(from: string, to: string): Promise<DayContext> {
  const [open, vac] = await Promise.all([
    db.selectFrom("open_days").select("day").where("day", ">=", from).where("day", "<=", to).execute(),
    db.selectFrom("vacations").select(["start_date", "end_date"]).where("end_date", ">=", from).where("start_date", "<=", to).execute(),
  ]);
  // السبت لاستفسارات واتساب فقط: لا يُعرض ولا يُحجز حتى لو فُتح سابقًا (الحجوزات القائمة لا تتغير).
  return { openDays: new Set(open.map((o) => o.day).filter((d) => !isNonBookingDay(d))), vacations: vac };
}

function inVacation(day: string, vacations: DayContext["vacations"]) {
  return vacations.some((v) => day >= v.start_date && day <= v.end_date);
}

/** هل اليوم مفتوح للحجز إداريًا؟ (مفتوح يدويًا وليس ضمن إجازة) */
export async function isDayBookable(day: string): Promise<boolean> {
  const ctx = await loadDayContext(day, day);
  return ctx.openDays.has(day) && !inVacation(day, ctx.vacations);
}

/** مواعيد يوم واحد مع حالتها، محسوبة على الخادم. */
export async function getDaySlots(day: string, opts: { cfg?: ScheduleConfig; now?: Date } = {}) {
  const cfg = opts.cfg ?? (await getSetting("schedule"));
  const now = opts.now ?? new Date();
  const schedule = generateDaySchedule(day, cfg);
  const dayStart = riyadhToDate(day, 0);
  // مواعيد رمضان قد تمتد بعد منتصف الليل؛ نغطي حتى نهاية آخر موعد مولَّد.
  const lastEnd = Math.max(1440, ...schedule.slots.map((s) => s.end));
  const dayEnd = riyadhToDate(day, lastEnd);

  const [bookings, closures] = await Promise.all([
    db.selectFrom("bookings").select(["slot_start", "slot_end", "status"])
      .where("status", "in", SLOT_OCCUPYING)
      .where("slot_start", "<", dayEnd).where("slot_end", ">", dayStart).execute(),
    db.selectFrom("closures").selectAll().where("day", "=", day).execute(),
  ]);
  const closedPeriods = new Set(closures.filter((c) => c.kind === "period").map((c) => c.period_key));
  const closedSlots = new Set(closures.filter((c) => c.kind === "slot" && c.slot_start).map((c) => (c.slot_start as Date).getTime()));
  const leadCutoff = now.getTime() + cfg.minLeadMinutes * 60000;

  const slots: SlotView[] = schedule.slots.map((s) => {
    const start = riyadhToDate(day, s.start);
    const end = riyadhToDate(day, s.end);
    const overlapping = bookings.find((b) => b.slot_start < end && b.slot_end > start);
    let state: SlotView["state"] = "available";
    if (overlapping) state = overlapping.status === "pending_payment" ? "held" : "booked";
    else if (closedPeriods.has(s.periodKey) || closedSlots.has(start.getTime())) state = "closed";
    else if (start.getTime() < leadCutoff) state = "past";
    return { start: start.toISOString(), end: end.toISOString(), startMinutes: s.start, periodKey: s.periodKey, state };
  });
  const activeCount = bookings.length;
  return { schedule, slots, activeCount, dailyLimit: cfg.dailyLimit, closures };
}

/** حالة الأيام لتقويم العميل. الأيام غير المفتوحة تُعرض «إجازة» حسب طلب صاحب الخدمة. */
export async function getCalendar(opts: { now?: Date } = {}) {
  await releaseExpiredHolds();
  const now = opts.now ?? new Date();
  const [cfg, booking] = await Promise.all([getSetting("schedule"), getSetting("booking")]);
  const today = riyadhDay(now);
  const last = addDays(today, booking.calendarDays - 1);
  // بعد منتصف الليل في رمضان تبقى مواعيد «الليلة السابقة» متاحة حتى 2:00، فنضيف أمس إن بقي فيه موعد قادم.
  const yesterday = addDays(today, -1);
  const ctx = await loadDayContext(yesterday, last);

  const days: { day: string; state: DayState; available: number }[] = [];
  /** أقرب موعد متاح للعرض المباشر على العميل */
  let nearest: { day: string; start: string; periodLabel: string } | null = null;
  const consider = (day: string, r: Awaited<ReturnType<typeof getDaySlots>>) => {
    if (nearest || r.activeCount >= r.dailyLimit) return;
    const s = r.slots.find((x) => x.state === "available");
    if (s) nearest = { day, start: s.start, periodLabel: r.schedule.periods.find((p) => p.key === s.periodKey)?.label ?? "" };
  };
  if (ctx.openDays.has(yesterday) && !inVacation(yesterday, ctx.vacations)) {
    const y = await getDaySlots(yesterday, { cfg, now });
    const avail = y.activeCount >= y.dailyLimit ? 0 : y.slots.filter((s) => s.state === "available").length;
    if (avail > 0) { days.push({ day: yesterday, state: "open", available: avail }); consider(yesterday, y); }
  }
  for (let d = today; d <= last; d = addDays(d, 1)) {
    if (!ctx.openDays.has(d) || inVacation(d, ctx.vacations)) { days.push({ day: d, state: "vacation", available: 0 }); continue; }
    const r = await getDaySlots(d, { cfg, now });
    const available = r.activeCount >= r.dailyLimit ? 0 : r.slots.filter((s) => s.state === "available").length;
    const anyFuture = r.slots.some((s) => s.state !== "past");
    days.push({ day: d, state: !anyFuture ? "past" : available > 0 ? "open" : "full", available });
    consider(d, r);
  }
  return { today, days, nearest: nearest as { day: string; start: string; periodLabel: string } | null };
}

/** فهرس أول موعد تبدأ منه count مواعيد متتالية متاحة داخل الفترة نفسها (أو -1). */
export function firstRunStart(slots: { start: string; state: string; periodKey: string }[], count: number, periodKey?: string | null) {
  const sorted = [...slots].sort((a, b) => a.start.localeCompare(b.start));
  for (let i = 0; i + count <= sorted.length; i++) {
    const run = sorted.slice(i, i + count);
    if (run.every((x) => x.state === "available" && x.periodKey === run[0].periodKey) && (!periodKey || run[0].periodKey === periodKey)) return slots.indexOf(run[0]);
  }
  return -1;
}

/** أقرب موعد متاح من يوم معيّن فصاعدًا، واختياريًا داخل فترة محددة، ولعدد مرضى (مواعيد متتالية). */
export async function findNearestSlot(opts: { fromDay?: string; periodKey?: string | null; now?: Date; count?: number } = {}) {
  const count = Math.max(1, opts.count ?? 1);
  const now = opts.now ?? new Date();
  const [cfg, booking] = await Promise.all([getSetting("schedule"), getSetting("booking")]);
  const today = riyadhDay(now);
  const start = opts.fromDay && opts.fromDay > today ? opts.fromDay : addDays(today, -1);
  const last = addDays(today, booking.calendarDays - 1);
  const ctx = await loadDayContext(start, last);
  for (let d = start; d <= last; d = addDays(d, 1)) {
    if (!ctx.openDays.has(d) || inVacation(d, ctx.vacations)) continue;
    const r = await getDaySlots(d, { cfg, now });
    if (r.activeCount + count > r.dailyLimit) continue;
    const i = firstRunStart(r.slots, count, opts.periodKey);
    const s = i >= 0 ? r.slots[i] : undefined;
    if (s) return { day: d, start: s.start, periodKey: s.periodKey, periodLabel: r.schedule.periods.find((p) => p.key === s.periodKey)?.label ?? "" };
  }
  return null;
}

/** أول يوم عمل مفتوح فعليًا بعد تاريخ معيّن (لا يُخترع من الجدول الأسبوعي). */
export async function nextOpenDayAfter(day: string): Promise<string | null> {
  const vacations = await db.selectFrom("vacations").select(["start_date", "end_date"]).where("end_date", ">", day).execute();
  const rows = await db.selectFrom("open_days").select("day").where("day", ">", day).orderBy("day").limit(60).execute();
  return rows.find((r) => !inVacation(r.day, vacations))?.day ?? null;
}

/** الإعلانات الظاهرة للعميل حاليًا، مع تاريخ الاستئناف المحسوب من الأيام المفتوحة. */
export async function getVisibleAnnouncements(now = new Date()) {
  const today = riyadhDay(now);
  const rows = await db.selectFrom("announcements")
    .leftJoin("vacations", "vacations.id", "announcements.vacation_id")
    .select([
      "announcements.id", "announcements.title", "announcements.body", "announcements.hide_mode",
      "announcements.show_from", "announcements.show_until", "vacations.start_date", "vacations.end_date",
      "announcements.title_en", "announcements.body_en",
    ])
    .where("announcements.is_visible", "=", true)
    .where((eb) => eb.or([eb("announcements.show_from", "is", null), eb("announcements.show_from", "<=", now)]))
    .where((eb) => eb.or([eb("announcements.show_until", "is", null), eb("announcements.show_until", ">", now)]))
    .execute();

  const out: { id: string; title: string; body: string; titleEn: string | null; bodyEn: string | null; vacationStart: string | null; vacationEnd: string | null; returnDay: string | null }[] = [];
  for (const r of rows) {
    const returnDay = r.end_date ? await nextOpenDayAfter(r.end_date) : null;
    if (r.hide_mode === "vacation_end" && r.end_date && today > r.end_date) continue;
    if (r.hide_mode === "return_day" && returnDay && today >= returnDay) continue;
    out.push({ id: r.id, title: r.title, body: r.body, titleEn: r.title_en, bodyEn: r.body_en, vacationStart: r.start_date, vacationEnd: r.end_date, returnDay });
  }
  return out;
}

