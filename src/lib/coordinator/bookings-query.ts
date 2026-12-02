import "server-only";
import { db } from "@/lib/db";
import type { BookingStatus, PaymentStatus } from "@/lib/db/schema";
import { addDays, riyadhDay, weekday } from "@/lib/time";
import { normalizeNationalId, normalizePhone } from "@/lib/validation";
import { blindIndex } from "@/lib/crypto";

export interface BookingFilters { q?: string; from?: string; to?: string; status?: string; payment?: string; review?: string; view?: string; date?: string }

export function resolveRange(f: BookingFilters) {
  const base = f.date && /^\d{4}-\d{2}-\d{2}$/.test(f.date) ? f.date : riyadhDay();
  if (f.view === "day") return { from: base, to: base };
  if (f.view === "week") { const s = addDays(base, -weekday(base)); return { from: s, to: addDays(s, 6) }; }
  if (f.view === "month") {
    const s = base.slice(0, 8) + "01";
    const [y, m] = s.split("-").map(Number);
    const e = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    return { from: s, to: e };
  }
  return { from: f.from || undefined, to: f.to || undefined };
}

export async function queryBookings(f: BookingFilters, limit = 500) {
  const { from, to } = resolveRange(f);
  let q = db.selectFrom("bookings").select([
    "id", "reference", "customer_name", "customer_phone", "day", "slot_start", "period_key", "status", "payment_status",
    "price_halalas", "needs_review", "created_at", "patient_age", "national_id_enc", "patient_id",
  ]);
  if (from) q = q.where("day", ">=", from);
  if (to) q = q.where("day", "<=", to);
  if (f.status) q = q.where("status", "=", f.status as BookingStatus);
  else if (!f.q) q = q.where("status", "!=", "cancelled"); // الملغاة لها قائمة مستقلة
  if (f.payment) q = q.where("payment_status", "=", f.payment as PaymentStatus);
  if (f.review === "1") q = q.where("needs_review", "=", true);
  const term = f.q?.trim();
  const nid = term ? normalizeNationalId(term) : null;
  if (nid) {
    q = q.where("national_id_hash", "=", blindIndex(nid));
  } else if (term) {
    const phone = normalizePhone(term);
    q = q.where((eb) => eb.or([
      eb("reference", "ilike", `%${term.replace(/[%_]/g, "")}%`),
      eb("customer_name", "ilike", `%${term.replace(/[%_]/g, "")}%`),
      eb("customer_phone", "like", `%${(phone ?? term).replace(/\D/g, "") || "__none__"}%`),
    ]));
  }
  return { rows: await q.orderBy("slot_start", "asc").limit(limit).execute(), from, to };
}
