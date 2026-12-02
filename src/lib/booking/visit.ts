import "server-only";
import { db } from "@/lib/db";
import { logBookingEvent } from "./events";

/** مراحل الدخول يوم الرقية: في السيارة ← في الصالة ← عند الشيخ ← انتهى. */
export type StageAction = "car" | "hall" | "sheikh" | "done" | "absent" | "reset";
export const STAGE_AR: Record<"car" | "hall" | "sheikh" | "done", string> = {
  car: "وصل — ينتظر في سيارته", hall: "في الصالة", sheikh: "عند الشيخ", done: "انتهى",
};

export class VisitError extends Error {}

export async function setVisitStage(bookingId: string, action: StageAction, actor: { id: string; name: string }) {
  const b = await db.selectFrom("bookings").select(["id", "status", "visit_stage", "day"]).where("id", "=", bookingId).executeTakeFirst();
  if (!b) throw new VisitError("الحجز غير موجود");
  if (!["confirmed", "completed", "no_show"].includes(b.status)) throw new VisitError("الكشف للحجوزات المؤكدة فقط (هذا الحجز غير مدفوع أو ملغى)");
  const now = new Date();
  const ev = (type: string, note: string, to?: string) =>
    logBookingEvent(db, { bookingId, type, from: b.status, to: to ?? null, actor: { type: "user", id: actor.id, name: actor.name }, note });

  switch (action) {
    case "car":
      await db.updateTable("bookings").set({ visit_stage: "car", arrived_at: now, status: "confirmed", updated_at: now }).where("id", "=", bookingId).execute();
      return ev("visit_arrived", "وصل وينتظر في سيارته");
    case "hall":
      await db.updateTable("bookings").set({ visit_stage: "hall", hall_at: now, arrived_at: b.visit_stage ? undefined : now, status: "confirmed", updated_at: now }).where("id", "=", bookingId).execute();
      return ev("visit_hall", "دخل الصالة");
    case "sheikh":
      await db.updateTable("bookings").set({ visit_stage: "sheikh", sheikh_at: now, status: "confirmed", updated_at: now }).where("id", "=", bookingId).execute();
      return ev("visit_sheikh", "دخل عند الشيخ");
    case "done":
      await db.updateTable("bookings").set({ visit_stage: "done", done_at: now, status: "completed", updated_at: now }).where("id", "=", bookingId).execute();
      return ev("visit_done", "انتهت الجلسة — حضر", "completed");
    case "absent":
      await db.updateTable("bookings").set({ visit_stage: null, status: "no_show", updated_at: now }).where("id", "=", bookingId).execute();
      return ev("visit_absent", "غائب — لم يحضر", "no_show");
    case "reset":
      await db.updateTable("bookings").set({ visit_stage: null, arrived_at: null, hall_at: null, sheikh_at: null, done_at: null, status: "confirmed", updated_at: now })
        .where("id", "=", bookingId).execute();
      return ev("visit_reset", "تراجع عن تسجيل الحضور", "confirmed");
  }
}
