import { NextResponse } from "next/server";
import { blindIndex } from "@/lib/crypto";
import { findNearestSlot } from "@/lib/booking/availability";
import { eligibilityFor } from "@/lib/patients/rules";
import { rateLimit } from "@/lib/ratelimit";
import { clientIpFrom } from "@/lib/request";
import { getSetting } from "@/lib/settings";
import { riyadhDay } from "@/lib/time";
import { fmtDay, fmtSar, fmtTime, periodLabel } from "@/lib/i18n/format";
import { langFromRequest } from "@/lib/i18n/locale";
import { normalizeNationalId } from "@/lib/validation";

export const dynamic = "force-dynamic";

/**
 * بعد إدخال بيانات المريض: أبكر تاريخ مسموح له (قاعدة الفاصل بين الزيارات)، والفترة التي يفضّلها الشيخ له،
 * والسعر بعد الخصم إن وُجد، وأقرب موعد مناسب. لا يعيد اسمًا ولا جوالًا ولا أي بيانات شخصية.
 */
export async function POST(req: Request) {
  const lang = langFromRequest(req);
  if (!(await rateLimit(`pcheck:${clientIpFrom(req.headers)}`, 20, 3600))) {
    return NextResponse.json({ error: lang === "en" ? "Too many attempts, please try later" : "محاولات كثيرة، حاول لاحقًا" }, { status: 429 });
  }
  let body: { nationalId?: string } = {};
  try { body = await req.json(); } catch { /* ignore */ }
  const nid = normalizeNationalId(String(body.nationalId ?? ""));
  if (!nid) return NextResponse.json({ error: lang === "en" ? "Invalid ID / iqama number" : "رقم الهوية أو الإقامة غير صحيح" }, { status: 422 });

  const [e, schedule] = await Promise.all([eligibilityFor(blindIndex(nid)), getSetting("schedule")]);
  const today = riyadhDay();
  const fromDay = e.earliestDay && e.earliestDay > today && !e.allowOnce ? e.earliestDay : undefined;
  const pref = e.patient?.preferred_period ?? null;
  const prefP = pref ? schedule.periods.find((p) => p.key === pref) : undefined;
  const prefLabel = prefP ? periodLabel(prefP.key, prefP.label, lang) : null;
  const [nearest, nearestPreferred] = await Promise.all([
    findNearestSlot({ fromDay }),
    pref ? findNearestSlot({ fromDay, periodKey: pref }) : Promise.resolve(null),
  ]);
  const view = (n: Awaited<ReturnType<typeof findNearestSlot>>) => n && ({
    day: n.day, dayLabel: fmtDay(n.day, lang), start: n.start, timeLabel: fmtTime(new Date(n.start), lang), periodLabel: periodLabel(n.periodKey, n.periodLabel, lang),
  });
  return NextResponse.json({
    returning: Boolean(e.patient),
    gapDays: e.gapDays,
    earliestDay: fromDay ?? null,
    earliestLabel: fromDay ? fmtDay(fromDay, lang) : null,
    preferredPeriod: pref && prefLabel ? { key: pref, label: prefLabel } : null,
    priceLabel: fmtSar(e.priceHalalas, lang),
    discountLabel: e.discountHalalas > 0 ? fmtSar(e.discountHalalas, lang) : null,
    nearest: view(nearest),
    nearestPreferred: view(nearestPreferred),
  }, { headers: { "Cache-Control": "no-store" } });
}
