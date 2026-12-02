import "server-only";
import { sql } from "kysely";
import { db } from "@/lib/db";
import type { Patient } from "@/lib/db/schema";
import { getSetting } from "@/lib/settings";
import { gapFor } from "./rules";

export interface PatientSummary {
  patient: Patient;
  /** عدد الزيارات المكتملة (حضر فعلًا) */
  visits: number;
  lastVisit: string | null;
  noShows: number;
  paidHalalas: number;
  gapDays: number;
  gapReason: "exception" | "discount" | "default";
}

/** ملخص زيارات مجموعة من المرضى. */
export async function patientSummaries(ids: string[]): Promise<Map<string, PatientSummary>> {
  const out = new Map<string, PatientSummary>();
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length) return out;
  const cfg = await getSetting("booking");
  const [patients, stats] = await Promise.all([
    db.selectFrom("patients").selectAll().where("id", "in", uniq).execute(),
    sql<{ patient_id: string; visits: string; last_visit: string | null; no_shows: string; paid: string }>`
      SELECT b.patient_id,
        count(*) FILTER (WHERE b.status = 'completed')::text AS visits,
        max(b.day) FILTER (WHERE b.status = 'completed')::text AS last_visit,
        count(*) FILTER (WHERE b.status = 'no_show')::text AS no_shows,
        coalesce(sum(p.amount_halalas - p.refunded_halalas) FILTER (WHERE p.status IN ('paid','partially_refunded')), 0)::text AS paid
      FROM bookings b LEFT JOIN payments p ON p.booking_id = b.id
      WHERE b.patient_id IN (${sql.join(uniq)})
      GROUP BY b.patient_id`.execute(db),
  ]);
  const st = new Map(stats.rows.map((r) => [r.patient_id, r]));
  for (const p of patients) {
    const s = st.get(p.id);
    const g = gapFor(p, cfg);
    out.set(p.id, {
      patient: p, visits: Number(s?.visits ?? 0), lastVisit: s?.last_visit ?? null, noShows: Number(s?.no_shows ?? 0),
      paidHalalas: Number(s?.paid ?? 0), gapDays: g.days, gapReason: g.reason,
    });
  }
  return out;
}
