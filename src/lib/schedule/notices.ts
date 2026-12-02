import "server-only";
import { db } from "@/lib/db";
import { sendWhatsAppTemplate } from "@/lib/notifications/whatsapp";
import { getSetting } from "@/lib/settings";
import { addDays, riyadhDay } from "@/lib/time";
import { buildWeek, diffWeeks, weekStartOf } from "./weekly";

/**
 * يُنشئ ملخص الأسبوع الحالي والقادم إن لم يوجد (أو يعيد بناءه عند force بعد تعديل الإعدادات)،
 * ويُشعر المنسق: في لوحة المنسق دائمًا، وعبر واتساب آليًا إن كانت الخدمة مفعّلة.
 */
export async function ensureWeeklyNotices(opts: { force?: boolean; now?: Date } = {}) {
  const cfg = await getSetting("schedule");
  const contact = await getSetting("contact");
  const today = riyadhDay(opts.now ?? new Date());
  const first = weekStartOf(today);
  const lastWorkOffset = Math.max(...cfg.workWeekdays, 0);
  // الأسبوع الذي انتهت أيام عمله يُتخطّى: نغطي الأسبوع الجاري (إن بقي فيه يوم عمل) والذي يليه
  const weeks = [first, addDays(first, 7), addDays(first, 14)].filter((ws) => addDays(ws, lastWorkOffset) >= today).slice(0, 2);
  let created = 0;
  for (const ws of weeks) {
    const existing = await db.selectFrom("schedule_notices").select(["id", "summary"]).where("week_start", "=", ws).executeTakeFirst();
    if (existing && !opts.force) continue;
    const digest = diffWeeks(ws, buildWeek(ws, cfg), buildWeek(addDays(ws, -7), cfg));
    if (existing && existing.summary === digest.summary) continue;
    const values = { has_changes: digest.hasChanges, summary: digest.summary, details: JSON.stringify({ days: digest.days, prevDays: digest.prevDays, changes: digest.changes }) };
    if (existing) await db.updateTable("schedule_notices").set({ ...values, read_at: null, read_by: null }).where("id", "=", existing.id).execute();
    else await db.insertInto("schedule_notices").values({ week_start: ws, ...values }).execute();
    created++;
    if (contact.coordinatorWhatsapp) {
      const r = await sendWhatsAppTemplate(contact.coordinatorWhatsapp, process.env.WHATSAPP_TEMPLATE_SCHEDULE_UPDATE, [digest.summary.slice(0, 900)]);
      await db.insertInto("notifications").values({ booking_id: null, kind: "schedule_update", status: r.status, body: digest.summary, provider_message_id: r.providerMessageId, error: r.error }).execute();
    }
  }
  return created;
}
