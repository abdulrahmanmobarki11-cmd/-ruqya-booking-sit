import "server-only";
import { db } from "@/lib/db";
import { generateDaySchedule } from "./generate";
import type { ScheduleConfig } from "./types";
import { riyadhToDate } from "@/lib/time";

/**
 * بعد تغيير الإعدادات: المواعيد غير المحجوزة تُحسب من جديد تلقائيًا (لأنها لا تُخزَّن).
 * أما الحجوزات المؤكدة فلا تُنقل أبدًا؛ نعلّم ما يتعارض منها مع الإعداد الجديد «يحتاج مراجعة» ليقرر المدير.
 */
export async function flagConflictingBookings(cfg: ScheduleConfig): Promise<number> {
  const rows = await db.selectFrom("bookings").select(["id", "day", "slot_start", "slot_end"])
    .where("status", "in", ["confirmed", "reschedule_requested", "refund_requested"])
    .where("slot_start", ">", new Date()).execute();
  const cache = new Map<string, ReturnType<typeof generateDaySchedule>>();
  let flagged = 0;
  for (const b of rows) {
    if (!cache.has(b.day)) cache.set(b.day, generateDaySchedule(b.day, cfg));
    const s = cache.get(b.day)!;
    const base = riyadhToDate(b.day, 0).getTime();
    const start = Math.round((b.slot_start.getTime() - base) / 60000), end = Math.round((b.slot_end.getTime() - base) / 60000);
    const blocked = s.blocks.find((x) => start < x.end && end > x.start);
    const fits = s.slots.some((x) => x.start === start);
    if (blocked || !fits) {
      await db.updateTable("bookings").set({
        needs_review: true,
        review_note: blocked ? `بعد تعديل الإعدادات أصبح هذا الموعد يتقاطع مع «${blocked.label}». لم يُغيَّر الموعد — راجعه وتواصل مع العميل إن لزم.`
          : "بعد تعديل الإعدادات لم يعد هذا الموعد ضمن شبكة المواعيد الجديدة. لم يُغيَّر — راجعه.",
      }).where("id", "=", b.id).execute();
      flagged++;
    }
  }
  return flagged;
}
