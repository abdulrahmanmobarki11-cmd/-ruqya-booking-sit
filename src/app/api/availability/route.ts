import { NextResponse } from "next/server";
import { bookingOpen } from "@/lib/readiness";
import { getDaySlots, isDayBookable, releaseExpiredHolds } from "@/lib/booking/availability";
import { rateLimit } from "@/lib/ratelimit";
import { clientIpFrom } from "@/lib/request";
import { getSetting } from "@/lib/settings";
import { isValidDay } from "@/lib/time";
import { fmtTime, periodLabel } from "@/lib/i18n/format";
import { langFromRequest } from "@/lib/i18n/locale";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const day = new URL(req.url).searchParams.get("day") ?? "";
  const lang = langFromRequest(req);
  if (!(await bookingOpen())) {
    return NextResponse.json({ error: lang === "en" ? "Online booking is not available yet" : "الحجز عبر الموقع غير متاح حاليًا" }, { status: 503 });
  }
  if (!isValidDay(day)) return NextResponse.json({ error: "تاريخ غير صالح" }, { status: 400 });
  if (!(await rateLimit(`avail:${clientIpFrom(req.headers)}`, 120, 60))) {
    return NextResponse.json({ error: "طلبات كثيرة، حاول بعد قليل" }, { status: 429 });
  }
  await releaseExpiredHolds();
  if (!(await isDayBookable(day))) return NextResponse.json({ day, bookable: false, periods: [] });
  const cfg = await getSetting("schedule");
  const { slots, activeCount, dailyLimit, schedule } = await getDaySlots(day, { cfg });
  const full = activeCount >= dailyLimit;
  const periods = schedule.periods.map((p) => ({
    key: p.key, label: periodLabel(p.key, p.label, lang),
    slots: slots.filter((s) => s.periodKey === p.key).map((s) => ({
      start: s.start, label: fmtTime(new Date(s.start), lang), available: !full && s.state === "available",
    })),
  })).filter((p) => p.slots.length > 0);
  return NextResponse.json({ day, bookable: true, remaining: Math.max(0, dailyLimit - activeCount), periods }, { headers: { "Cache-Control": "no-store" } });
}
