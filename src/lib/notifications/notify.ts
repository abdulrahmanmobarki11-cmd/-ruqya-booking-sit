import "server-only";
import { db } from "@/lib/db";
import { getSetting } from "@/lib/settings";
import { bookingVars, renderTemplate } from "./templates";
import { sendWhatsAppTemplate } from "./whatsapp";

/** يرسل رسالة (تأكيد/تذكير) ويسجّل حالتها: أُرسلت / فشلت / تنتظر الإعداد. لا يدّعي الإرسال إن لم تكن الخدمة مفعّلة. */
export async function notifyBooking(bookingId: string, kind: "confirmation" | "reminder") {
  const b = await db.selectFrom("bookings").selectAll().where("id", "=", bookingId).executeTakeFirst();
  if (!b || b.anonymized_at) return null;
  if (kind === "confirmation") {
    const already = await db.selectFrom("notifications").select("id")
      .where("booking_id", "=", bookingId).where("kind", "=", "confirmation").where("status", "=", "sent").executeTakeFirst();
    if (already) return null;
  }
  const [templates, content, contact] = await Promise.all([getSetting("templates"), getSetting("content"), getSetting("contact")]);
  const vars = bookingVars(b, content.serviceName, contact.coordinatorWhatsapp || contact.displayPhone);
  const body = renderTemplate(kind === "confirmation" ? templates.confirmation : templates.reminder, vars);
  const tpl = kind === "confirmation" ? process.env.WHATSAPP_TEMPLATE_CONFIRMATION : process.env.WHATSAPP_TEMPLATE_REMINDER;
  const params = kind === "confirmation"
    ? [vars.reference, vars.service, vars.date, vars.time, vars.amount, vars.contact]
    : [vars.reference, vars.date, vars.time, vars.contact];
  const r = await sendWhatsAppTemplate(b.customer_phone, tpl, params);
  await db.insertInto("notifications").values({
    booking_id: bookingId, kind, status: r.status, body, provider_message_id: r.providerMessageId, error: r.error,
  }).execute();
  return r;
}
