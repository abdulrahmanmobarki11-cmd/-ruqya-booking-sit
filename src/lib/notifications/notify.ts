import "server-only";
import { db } from "@/lib/db";
import type { Booking } from "@/lib/db/schema";
import { appUrl } from "@/lib/env";
import { getSetting } from "@/lib/settings";
import { decrypt } from "@/lib/crypto";
import { fmtTime } from "@/lib/i18n/format";
import { bookingVars, renderTemplate, waLink } from "./templates";
import { fmtSar } from "@/lib/i18n/format";
import { sendWhatsAppTemplate } from "./whatsapp";

export type MessageKind = "confirmation" | "reminder" | "cancellation" | "payment_request";

const TEMPLATE_KEY = {
  ar: { confirmation: "confirmation", reminder: "reminder", cancellation: "cancelledUnpaid", payment_request: "paymentRequest" },
  en: { confirmation: "confirmationEn", reminder: "reminderEn", cancellation: "cancelledUnpaidEn", payment_request: "paymentRequestEn" },
} as const;
const ENV_TEMPLATE: Record<MessageKind, string | undefined> = {
  confirmation: process.env.WHATSAPP_TEMPLATE_CONFIRMATION,
  reminder: process.env.WHATSAPP_TEMPLATE_REMINDER,
  cancellation: process.env.WHATSAPP_TEMPLATE_CANCELLATION,
  payment_request: process.env.WHATSAPP_TEMPLATE_PAYMENT_REQUEST,
};

/** يبني نص رسالة لحجز معيّن بلغة العميل التي حجز بها، ورابط واتساب جاهزًا لإرسالها يدويًا. */
export async function buildBookingMessage(b: Booking, kind: MessageKind) {
  const [templates, content, contact] = await Promise.all([getSetting("templates"), getSetting("content"), getSetting("contact")]);
  const lang = b.lang === "en" ? "en" : "ar";
  const vars = bookingVars(b, lang === "en" ? content.serviceNameEn : content.serviceName, contact.coordinatorWhatsapp || contact.displayPhone, {
    attendance: lang === "en" ? content.attendanceNotesEn : content.attendanceNotes, bank: contact.bankDetails, link: `${appUrl()}/book`,
    location: contact.mapUrl,
  }, lang);
  if (kind === "payment_request") Object.assign(vars, await paymentVars(b, lang));
  const body = renderTemplate(templates[TEMPLATE_KEY[lang][kind]], vars);
  return { body, vars, waUrl: b.customer_phone !== "—" ? waLink(b.customer_phone, body) : null };
}

/** متغيرات رسالة الدفع الموحدة: مرضى الطلب، والمجموع، والحساب البنكي، ورابط رفع الإيصال. */
async function paymentVars(b: Booking, lang: "ar" | "en") {
  const [bank, booking] = await Promise.all([getSetting("bank"), getSetting("booking")]);
  const group = b.group_id ? await db.selectFrom("booking_groups").selectAll().where("id", "=", b.group_id).executeTakeFirst() : null;
  const members = b.group_id
    ? await db.selectFrom("bookings").select(["customer_name", "slot_start", "price_halalas", "status"]).where("group_id", "=", b.group_id)
        .where("status", "=", "pending_payment").orderBy("slot_start").execute()
    : [b];
  const total = members.reduce((a, m) => a + m.price_halalas, 0);
  let token: string | null = null;
  try { token = group?.access_token_enc ? decrypt(group.access_token_enc) : null; } catch { token = null; }
  const leadRef = group?.lead_reference ?? b.reference;
  const L = (ar: string, en: string) => (lang === "en" ? en : ar);
  return {
    amountHalalas: total,
    amount: fmtSar(total, lang),
    price: fmtSar(booking.priceHalalas, lang),
    reference: leadRef,
    patients: members.length > 1
      ? `${L("المرضى", "Patients")} (${members.length}):\n${members.map((m, i) => `${i + 1}) ${m.customer_name} — ${fmtTime(m.slot_start, lang)}`).join("\n")}`
      : `${L("المريض", "Patient")}: ${members[0].customer_name} — ${fmtTime(members[0].slot_start, lang)}`,
    bankName: bank.bankName, accountName: bank.accountName, accountNumber: bank.accountNumber, iban: bank.iban,
    hours: String(booking.manualPaymentHours),
    receiptLink: token ? `${appUrl()}/booking/status?ref=${encodeURIComponent(leadRef)}&t=${encodeURIComponent(token)}#receipt` : L("صفحة طلبك", "your booking page"),
  };
}

/**
 * يرسل رسالة آليًا إن كانت خدمة واتساب مفعّلة، ويسجّل حالتها: أُرسلت / فشلت / تنتظر الإعداد.
 * لا يدّعي الإرسال إن لم تكن الخدمة مفعّلة — عندها يستخدم المنسق زر الإرسال اليدوي.
 */
export async function notifyBooking(bookingId: string, kind: MessageKind) {
  const b = await db.selectFrom("bookings").selectAll().where("id", "=", bookingId).executeTakeFirst();
  if (!b || b.anonymized_at) return null;
  if (kind === "confirmation" || kind === "cancellation") {
    const already = await db.selectFrom("notifications").select("id")
      .where("booking_id", "=", bookingId).where("kind", "=", kind).where("status", "=", "sent").executeTakeFirst();
    if (already) return null;
  }
  const { body, vars } = await buildBookingMessage(b, kind);
  const params = kind === "confirmation" ? [vars.reference, vars.service, vars.date, vars.time, vars.amount, vars.contact]
    : kind === "cancellation" ? [vars.reference, vars.date, vars.time, vars.link]
    : kind === "payment_request" ? [vars.reference, vars.date, vars.time, vars.amount, vars.deadline]
    : [vars.reference, vars.date, vars.time, vars.contact];
  const r = await sendWhatsAppTemplate(b.customer_phone, ENV_TEMPLATE[kind], params, b.lang === "en" ? "en" : process.env.WHATSAPP_TEMPLATE_LANG || "ar");
  await db.insertInto("notifications").values({
    booking_id: bookingId, kind, status: r.status, body, provider_message_id: r.providerMessageId, error: r.error,
  }).execute();
  return r;
}
