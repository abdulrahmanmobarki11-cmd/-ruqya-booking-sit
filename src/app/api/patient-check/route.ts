import { NextResponse } from "next/server";
import { bookingOpen } from "@/lib/readiness";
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
  if (!(await bookingOpen())) {
    return NextResponse.json({ error: lang === "en" ? "Online booking is not available yet" : "الحجز عبر الموقع غير متاح حاليًا" }, { status: 503 });
  }
  if (!(await rateLimit(`pcheck:${clientIpFrom(req.headers)}`, 20, 3600))) {
    return NextResponse.json({ error: lang === "en" ? "Too many attempts, please try later" : "محاولات كثيرة، حاول لاحقًا" }, { status: 429 });
  }
  let body: { nationalId?: string; nationalIds?: string[] } = {};
  try { body = await req.json(); } catch { /* ignore */ }
  const raw = Array.isArray(body.nationalIds) ? body.nationalIds : [String(body.nationalId ?? "")];
  const booking = await getSetting("booking");
  if (raw.length < 1 || raw.length > booking.maxPatientsPerBooking) {
    return NextResponse.json({ error: lang === "en" ? `A maximum of ${booking.maxPatientsPerBooking} patients per booking.` : `الحد الأقصى ${booking.maxPatientsPerBooking} مرضى في الطلب الواحد.` }, { status: 422 });
  }
  const nids = raw.map((v) => normalizeNationalId(String(v)));
  const bad = nids.findIndex((n) => !n);
  if (bad >= 0) return NextResponse.json({ error: lang === "en" ? "Invalid ID / iqama number" : "رقم الهوية أو الإقامة غير صحيح", patientIndex: bad }, { status: 422 });
  const dup = nids.findIndex((n, i) => nids.indexOf(n) !== i);
  if (dup >= 0) return NextResponse.json({ error: lang === "en" ? "The same ID number is entered twice." : "رقم الهوية مكرر: لكل مريض رقم هوية مختلف.", patientIndex: dup }, { status: 422 });
  const count = nids.length;

  const [all, schedule] = await Promise.all([Promise.all(nids.map((n) => eligibilityFor(blindIndex(n!)))), getSetting("schedule")]);
  const today = riyadhDay();
  // أبكر يوم يصلح للجميع (قاعدة الفاصل لكل مريض)
  const froms = all.map((e) => (e.earliestDay && e.earliestDay > today && !e.allowOnce ? e.earliestDay : undefined)).filter(Boolean) as string[];
  const fromDay = froms.sort().at(-1);
  const e = all[0];
  const pref = count === 1 ? e.patient?.preferred_period ?? null : null;
  const prefP = pref ? schedule.periods.find((p) => p.key === pref) : undefined;
  const prefLabel = prefP ? periodLabel(prefP.key, prefP.label, lang) : null;
  const [nearest, nearestPreferred] = await Promise.all([
    findNearestSlot({ fromDay, count }),
    pref ? findNearestSlot({ fromDay, periodKey: pref, count }) : Promise.resolve(null),
  ]);
  const view = (n: Awaited<ReturnType<typeof findNearestSlot>>) => n && ({
    day: n.day, dayLabel: fmtDay(n.day, lang), start: n.start, timeLabel: fmtTime(new Date(n.start), lang), periodLabel: periodLabel(n.periodKey, n.periodLabel, lang),
  });
  const total = all.reduce((a, x) => a + x.priceHalalas, 0);
  return NextResponse.json({
    count,
    totalLabel: fmtSar(total, lang),
    patients: all.map((x) => ({ returning: Boolean(x.patient), priceLabel: fmtSar(x.priceHalalas, lang), discountLabel: x.discountHalalas > 0 ? fmtSar(x.discountHalalas, lang) : null })),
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
