import "server-only";
import { sql } from "kysely";
import { db } from "@/lib/db";
import { blindIndex, bookingReference, encrypt, randomToken, sha256 } from "@/lib/crypto";
import { appUrl } from "@/lib/env";
import { getProvider } from "@/lib/payments";
import { getSetting } from "@/lib/settings";
import { isValidDay } from "@/lib/time";
import { getDaySlots, isDayBookable, releaseExpiredHolds } from "./availability";
import { logBookingEvent } from "./events";
import { SLOT_OCCUPYING } from "./statuses";

export class BookingError extends Error {
  constructor(public code: "invalid" | "day_closed" | "slot_unavailable" | "day_full" | "payment_unavailable", message: string) { super(message); }
}

function isExclusionViolation(e: unknown) {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "23P01";
}

export interface CreateBookingInput {
  day: string; slotStart: string; name: string; phone: string; policyVersion: string;
  /** عمر المريض ورقم هويته/إقامته (يُخزَّن مشفّرًا) */
  age: number; nationalId: string;
}

/** مزوّد «التحويل البنكي» اليدوي: لا بوابة، والتأكيد بقرار المنسق بعد التحقق من وصول المبلغ. */
export const MANUAL_PROVIDER = "bank_transfer";
/** حد الحجوزات النشطة القادمة لنفس رقم الهوية (منع إشغال مواعيد كثيرة). */
const MAX_ACTIVE_PER_ID = 2;

/**
 * ينشئ حجزًا مؤقتًا (بانتظار الدفع) ثم جلسة دفع لدى المزوّد.
 * الحماية من الحجز المزدوج:
 *  - التحقق من التوفر يُعاد حسابه على الخادم من الإعدادات الحالية.
 *  - قفل استشاري لكل يوم داخل المعاملة لضبط الحد اليومي.
 *  - قيد EXCLUDE في قاعدة البيانات يمنع أي تداخل زمني حتى عند التزامن.
 */
export async function createBooking(input: CreateBookingInput) {
  if (!isValidDay(input.day)) throw new BookingError("invalid", "تاريخ غير صالح");
  await releaseExpiredHolds();
  if (!(await isDayBookable(input.day))) throw new BookingError("day_closed", "هذا اليوم غير متاح للحجز");

  const [bookingCfg, content] = await Promise.all([getSetting("booking"), getSetting("content")]);
  if (input.policyVersion !== content.policyVersion) {
    throw new BookingError("invalid", "تم تحديث السياسات. يرجى مراجعتها والموافقة عليها من جديد.");
  }
  const { slots } = await getDaySlots(input.day);
  const wanted = new Date(input.slotStart).getTime();
  const slot = slots.find((s) => new Date(s.start).getTime() === wanted);
  if (!slot || slot.state !== "available") throw new BookingError("slot_unavailable", "هذا الموعد لم يعد متاحًا، يرجى اختيار موعد آخر");

  const manual = bookingCfg.paymentMode !== "online";
  const provider = manual ? null : getProvider(); // يرمي خطأ إن كان المزوّد غير صالح لهذه البيئة
  const nidHash = blindIndex(input.nationalId);
  const activeForId = await db.selectFrom("bookings").select((eb) => eb.fn.countAll<string>().as("n"))
    .where("national_id_hash", "=", nidHash).where("status", "in", ["pending_payment", "confirmed", "reschedule_requested"])
    .where("slot_start", ">", new Date()).executeTakeFirstOrThrow();
  if (Number(activeForId.n) >= MAX_ACTIVE_PER_ID) {
    throw new BookingError("invalid", "يوجد لهذا المريض حجوزات قائمة. للتعديل أو حجز إضافي تواصل مع المنسق عبر واتساب.");
  }
  const token = randomToken(24);
  const holdExpires = new Date(Date.now() + bookingCfg.holdMinutes * 60000);
  // المهلة 6 ساعات افتراضيًا، ولا تتجاوز وقت الموعد نفسه.
  const paymentDue = new Date(Math.min(Date.now() + bookingCfg.manualPaymentHours * 3600_000, new Date(slot.start).getTime()));
  const scheduleCfg = await getSetting("schedule");

  let booking: { id: string; reference: string };
  try {
    booking = await db.transaction().execute(async (trx) => {
      await sql`SELECT pg_advisory_xact_lock(hashtext(${"booking-day:" + input.day}))`.execute(trx);
      const { count } = await trx.selectFrom("bookings").select((eb) => eb.fn.countAll<string>().as("count"))
        .where("day", "=", input.day).where("status", "in", SLOT_OCCUPYING).executeTakeFirstOrThrow();
      if (Number(count) >= scheduleCfg.dailyLimit) throw new BookingError("day_full", "اكتمل الحجز لهذا اليوم");

      for (let attempt = 0; attempt < 5; attempt++) {
        const reference = bookingReference();
        const exists = await trx.selectFrom("bookings").select("id").where("reference", "=", reference).executeTakeFirst();
        if (exists) continue;
        const row = await trx.insertInto("bookings").values({
          reference, access_token_hash: sha256(token), customer_name: input.name, customer_phone: input.phone,
          patient_age: input.age, national_id_enc: encrypt(input.nationalId), national_id_hash: nidHash,
          payment_due_at: manual ? paymentDue : null,
          day: input.day, slot_start: slot.start, slot_end: slot.end, period_key: slot.periodKey,
          price_halalas: bookingCfg.priceHalalas, status: "pending_payment", payment_status: "pending",
          hold_expires_at: manual ? null : holdExpires, terms_version: input.policyVersion, consent_at: new Date(),
        }).returning(["id", "reference"]).executeTakeFirstOrThrow();
        await logBookingEvent(trx, {
          bookingId: row.id, type: "created", to: "pending_payment", actor: { type: "customer" },
          note: manual ? `طلب حجز بانتظار التحويل البنكي حتى ${paymentDue.toISOString()}` : `حجز مؤقت حتى ${holdExpires.toISOString()}`,
          data: { policyVersion: input.policyVersion, paymentMode: bookingCfg.paymentMode },
        });
        return row;
      }
      throw new Error("تعذر توليد رقم حجز فريد");
    });
  } catch (e) {
    if (isExclusionViolation(e)) throw new BookingError("slot_unavailable", "سبقك أحد إلى هذا الموعد، يرجى اختيار موعد آخر");
    throw e;
  }

  const returnUrl = `${appUrl()}/booking/status?ref=${encodeURIComponent(booking.reference)}&t=${encodeURIComponent(token)}`;
  if (manual || !provider) {
    await db.insertInto("payments").values({
      booking_id: booking.id, provider: MANUAL_PROVIDER, provider_ref: `bt_${booking.reference}`,
      amount_halalas: bookingCfg.priceHalalas, status: "pending", method: "تحويل بنكي",
    }).execute();
    return { reference: booking.reference, token, checkoutUrl: null, statusUrl: returnUrl, holdExpires: null, paymentDue };
  }
  try {
    const checkout = await provider.createCheckout({
      bookingId: booking.id, reference: booking.reference, amountHalalas: bookingCfg.priceHalalas, currency: "SAR",
      description: `${content.serviceName} — حجز ${booking.reference}`, returnUrl, expiresAt: holdExpires,
    });
    await db.insertInto("payments").values({
      booking_id: booking.id, provider: provider.id, provider_ref: checkout.providerRef,
      amount_halalas: bookingCfg.priceHalalas, status: "pending", checkout_url: checkout.checkoutUrl,
    }).execute();
    return { reference: booking.reference, token, checkoutUrl: checkout.checkoutUrl, statusUrl: returnUrl, holdExpires, paymentDue: null };
  } catch (e) {
    await db.updateTable("bookings")
      .set({ status: "cancelled", payment_status: "failed", cancel_reason: "payment_init_failed", updated_at: new Date() })
      .where("id", "=", booking.id).execute();
    await logBookingEvent(db, {
      bookingId: booking.id, type: "payment_init_failed", from: "pending_payment", to: "cancelled", actor: { type: "system" },
      note: "تعذر إنشاء جلسة الدفع لدى المزوّد", data: { error: (e as Error).message.slice(0, 200) },
    });
    throw new BookingError("payment_unavailable", "تعذر الاتصال ببوابة الدفع حاليًا. لم يُحجز الموعد، يرجى المحاولة لاحقًا.");
  }
}

/** جلب حجز للعميل برقم الحجز ورمز الوصول السري (المرسل في رابط العودة فقط). */
export async function getBookingForCustomer(reference: string, token: string) {
  const b = await db.selectFrom("bookings").selectAll().where("reference", "=", reference).executeTakeFirst();
  if (!b || b.access_token_hash !== sha256(token)) return null;
  return b;
}
