import { NextResponse } from "next/server";
import { blindIndex } from "@/lib/crypto";
import { findNearestSlot } from "@/lib/booking/availability";
import { eligibilityFor } from "@/lib/patients/rules";
import { rateLimit } from "@/lib/ratelimit";
import { clientIpFrom } from "@/lib/request";
import { getSetting } from "@/lib/settings";
import { formatDayAr, formatSar, formatTimeAr, riyadhDay } from "@/lib/time";
import { normalizeNationalId } from "@/lib/validation";

export const dynamic = "force-dynamic";

/**
 * بعد إدخال بيانات المريض: أبكر تاريخ مسموح له (قاعدة الفاصل بين الزيارات)، والفترة التي يفضّلها الشيخ له،
 * والسعر بعد الخصم إن وُجد، وأقرب موعد مناسب. لا يعيد اسمًا ولا جوالًا ولا أي بيانات شخصية.
 */
export async function POST(req: Request) {
  if (!(await rateLimit(`pcheck:${clientIpFrom(req.headers)}`, 20, 3600))) {
    return NextResponse.json({ error: "محاولات كثيرة، حاول لاحقًا" }, { status: 429 });
  }
  let body: { nationalId?: string } = {};
  try { body = await req.json(); } catch { /* ignore */ }
  const nid = normalizeNationalId(String(body.nationalId ?? ""));
  if (!nid) return NextResponse.json({ error: "رقم الهوية أو الإقامة غير صحيح" }, { status: 422 });

  const [e, schedule] = await Promise.all([eligibilityFor(blindIndex(nid)), getSetting("schedule")]);
  const today = riyadhDay();
  const fromDay = e.earliestDay && e.earliestDay > today && !e.allowOnce ? e.earliestDay : undefined;
  const pref = e.patient?.preferred_period ?? null;
  const prefLabel = pref ? (schedule.periods.find((p) => p.key === pref)?.label ?? null) : null;
  const [nearest, nearestPreferred] = await Promise.all([
    findNearestSlot({ fromDay }),
    pref ? findNearestSlot({ fromDay, periodKey: pref }) : Promise.resolve(null),
  ]);
  const view = (n: Awaited<ReturnType<typeof findNearestSlot>>) => n && ({
    day: n.day, dayLabel: formatDayAr(n.day), start: n.start, timeLabel: formatTimeAr(new Date(n.start)), periodLabel: n.periodLabel,
  });
  return NextResponse.json({
    returning: Boolean(e.patient),
    gapDays: e.gapDays,
    earliestDay: fromDay ?? null,
    earliestLabel: fromDay ? formatDayAr(fromDay) : null,
    preferredPeriod: pref && prefLabel ? { key: pref, label: prefLabel } : null,
    priceLabel: formatSar(e.priceHalalas),
    discountLabel: e.discountHalalas > 0 ? formatSar(e.discountHalalas) : null,
    nearest: view(nearest),
    nearestPreferred: view(nearestPreferred),
  }, { headers: { "Cache-Control": "no-store" } });
}
