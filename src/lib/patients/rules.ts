import "server-only";
import type { Kysely, Transaction } from "kysely";
import { db } from "@/lib/db";
import type { DB, Patient } from "@/lib/db/schema";
import { getSetting, type BookingSettings } from "@/lib/settings";
import { addDays } from "@/lib/time";

/** الحالات التي تُعدّ «زيارة» أو موعدًا قائمًا لأغراض الفاصل بين الزيارات (الإلغاء وعدم الحضور لا يُحتسبان). */
export const VISIT_COUNTING = ["pending_payment", "confirmed", "reschedule_requested", "refund_requested", "completed"] as const;

export function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);
}

/** الفاصل المطبَّق على المريض: استثناء المنسق، وإلا 30 يومًا لمن له خصم، وإلا القاعدة العامة (13 يومًا). */
export function gapFor(p: Pick<Patient, "min_gap_days" | "discount_halalas"> | null, cfg: BookingSettings) {
  if (p?.min_gap_days) return { days: p.min_gap_days, reason: "exception" as const };
  if (p && p.discount_halalas > 0) return { days: cfg.discountGapDays, reason: "discount" as const };
  return { days: cfg.minGapDays, reason: "default" as const };
}

export interface Eligibility {
  patient: Patient | null;
  gapDays: number;
  gapReason: "exception" | "discount" | "default";
  /** آخر يوم زيارة/موعد محتسب */
  lastDay: string | null;
  /** أبكر يوم يمكن الحجز فيه بعد آخر زيارة (null = لا قيد) */
  earliestDay: string | null;
  allowOnce: boolean;
  priceHalalas: number;
  discountHalalas: number;
}

export async function eligibilityFor(nidHash: string, q: Kysely<DB> | Transaction<DB> = db): Promise<Eligibility> {
  const cfg = await getSetting("booking");
  const patient = (await q.selectFrom("patients").selectAll().where("national_id_hash", "=", nidHash).executeTakeFirst()) ?? null;
  const g = gapFor(patient, cfg);
  const last = patient
    ? await q.selectFrom("bookings").select("day").where("patient_id", "=", patient.id)
        .where("status", "in", [...VISIT_COUNTING]).orderBy("day", "desc").executeTakeFirst()
    : undefined;
  const discount = patient?.discount_halalas ?? 0;
  return {
    patient, gapDays: g.days, gapReason: g.reason, lastDay: last?.day ?? null,
    earliestDay: last ? addDays(last.day, g.days) : null,
    allowOnce: Boolean(patient?.allow_once),
    priceHalalas: Math.max(0, cfg.priceHalalas - discount), discountHalalas: discount,
  };
}

/** هل يُسمح بالحجز في هذا اليوم؟ يُفحص الفاصل مع كل موعد محتسب قبله وبعده. */
export async function checkGap(patientId: string | null, day: string, gapDays: number, q: Kysely<DB> | Transaction<DB> = db) {
  if (!patientId) return { ok: true as const };
  const rows = await q.selectFrom("bookings").select("day").where("patient_id", "=", patientId)
    .where("status", "in", [...VISIT_COUNTING]).execute();
  const conflict = rows.find((r) => Math.abs(daysBetween(day, r.day)) < gapDays);
  return conflict ? { ok: false as const, conflictDay: conflict.day } : { ok: true as const };
}
