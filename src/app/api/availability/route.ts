import { NextResponse } from "next/server";
import { getDaySlots, isDayBookable, releaseExpiredHolds } from "@/lib/booking/availability";
import { rateLimit } from "@/lib/ratelimit";
import { clientIpFrom } from "@/lib/request";
import { getSetting } from "@/lib/settings";
import { formatTimeAr, isValidDay } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const day = new URL(req.url).searchParams.get("day") ?? "";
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
    key: p.key, label: p.label,
    slots: slots.filter((s) => s.periodKey === p.key).map((s) => ({
      start: s.start, label: formatTimeAr(new Date(s.start)), available: !full && s.state === "available",
    })),
  })).filter((p) => p.slots.length > 0);
  return NextResponse.json({ day, bookable: true, periods }, { headers: { "Cache-Control": "no-store" } });
}
