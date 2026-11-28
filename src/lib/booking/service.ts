import "server-only";
import { sql } from "kysely";
import { db } from "@/lib/db";
import { blindIndex, bookingReference, encrypt, randomToken, sha256 } from "@/lib/crypto";
import { appUrl } from "@/lib/env";
import { getProvider } from "@/lib/payments";
import { getSetting } from "@/lib/settings";
import { addDays, formatDayAr, isValidDay } from "@/lib/time";
import { fmtDay } from "@/lib/i18n/format";
import { checkGap, eligibilityFor } from "@/lib/patients/rules";
import { getDaySlots, isDayBookable, releaseExpiredHolds } from "./availability";
import { logBookingEvent } from "./events";
import { SLOT_OCCUPYING } from "./statuses";

export type BookingErrorCode = "invalid" | "day_closed" | "slot_unavailable" | "day_full" | "payment_unavailable" | "too_soon" | "policy_changed" | "taken";
export class BookingError extends Error {
  constructor(public code: BookingErrorCode, message: string, public data: { earliestDay?: string; gapDays?: number } = {}) { super(message); }
}

/** رسائل أخطاء الحجز بلغة العميل. */
export function bookingErrorText(e: BookingError, lang: "ar" | "en"): string {
  const d = e.data.earliestDay ? fmtDay(e.data.earliestDay, lang) : "";
  const M: Record<BookingErrorCode, [string, string]> = {
    invalid: ["بيانات غير صالحة", "Invalid details"],
    day_closed: ["هذا اليوم غير متاح للحجز", "This day is not open for booking"],
    slot_unavailable: ["هذا الموعد لم يعد متاحًا، يرجى اختيار موعد آخر", "This time is no longer available. Please choose another."],
    taken: ["سبقك أحد إلى هذا الموعد، يرجى اختيار موعد آخر", "Someone just booked this time. Please choose another."],
    day_full: ["اكتمل الحجز لهذا اليوم", "This day is fully booked"],
    payment_unavailable: ["تعذر الاتصال ببوابة الدفع حاليًا. لم يُحجز الموعد، يرجى المحاولة لاحقًا.", "We couldn't reach the payment provider. The appointment was not booked; please try again later."],
    policy_changed: ["تم تحديث السياسات. يرجى مراجعتها والموافقة عليها من جديد.", "Our policies were updated. Please review and accept them again."],
    too_soon: [
      `يمكن للمريض الحجز مرة كل ${e.data.gapDays ?? ""} يومًا. أقرب تاريخ متاح له: ${d}. للاستثناء تواصل مع المنسق.`,
      `Appointments can be booked once every ${e.data.gapDays ?? ""} days. The earliest date available: ${d}. Contact the coordinator for an exception.`,
    ],
  };
  return M[e.code][lang === "en" ? 1 : 0];
}

function isExclusionViolation(e: unknown) {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "23P01";
}

export interface CreateBookingInput {
  day: string; slotStart: string; name: string; phone: string; policyVersion: string;
  /** عمر المريض ورقم هويته/إقامته (يُخزَّن مشفّرًا) */
  age: number; nationalId: string;
  /** لغة العميل — تُرسل رسائله بها */
  lang?: "ar" | "en";
}

/** مزوّد «التحويل البنكي» اليدوي: لا بوابة، والتأكيد بقرار المنسق بعد التحقق من وصول المبلغ. */
export const MANUAL_PROVIDER = "bank_transfer";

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
    throw new BookingError("policy_changed", "تم تحديث السياسات. يرجى مراجعتها والموافقة عليها من جديد.");
  }
  const { slots } = await getDaySlots(input.day);
  const wanted = new Date(input.slotStart).getTime();
  const slot = slots.find((s) => new Date(s.start).getTime() === wanted);
  if (!slot || slot.state !== "available") throw new BookingError("slot_unavailable", "هذا الموعد لم يعد متاحًا، يرجى اختيار موعد آخر");

  const manual = bookingCfg.paymentMode !== "online";
  const provider = manual ? null : getProvider(); // يرمي خطأ إن كان المزوّد غير صالح لهذه البيئة
  const nidHash = blindIndex(input.nationalId);
  const token = randomToken(24);
  const holdExpires = new Date(Date.now() + bookingCfg.holdMinutes * 60000);
  // المهلة 6 ساعات افتراضيًا، ولا تتجاوز وقت الموعد نفسه.
  const paymentDue = new Date(Math.min(Date.now() + bookingCfg.manualPaymentHours * 3600_000, new Date(slot.start).getTime()));
  const scheduleCfg = await getSetting("schedule");

  let booking: { id: string; reference: string; price: number };
  try {
    booking = await db.transaction().execute(async (trx) => {
      // قفل لكل مريض (لقاعدة الفاصل بين الزيارات) ثم لكل يوم (للحد اليومي)
      await sql`SELECT pg_advisory_xact_lock(hashtext(${"patient:" + nidHash}))`.execute(trx);
      await sql`SELECT pg_advisory_xact_lock(hashtext(${"booking-day:" + input.day}))`.execute(trx);

      // ملف المريض: يُنشأ أول مرة، وتُحدَّث بياناته عند كل حجز
      const elig = await eligibilityFor(nidHash, trx);
      let patientId = elig.patient?.id ?? null;
      let usedAllowOnce = false;
      const gap = await checkGap(patientId, input.day, elig.gapDays, trx);
      if (!gap.ok) {
        if (elig.allowOnce) usedAllowOnce = true;
        else {
          const earliest = addDays(gap.conflictDay, elig.gapDays);
          const ed = earliest > input.day ? earliest : addDays(input.day, 1);
          throw new BookingError("too_soon", `يمكن للمريض الحجز مرة كل ${elig.gapDays} يومًا. أقرب تاريخ متاح له: ${formatDayAr(ed)}.`, { earliestDay: ed, gapDays: elig.gapDays });
        }
      }
      if (patientId) {
        await trx.updateTable("patients").set({
          name: input.name, phone: input.phone, age: input.age, updated_at: new Date(), ...(usedAllowOnce ? { allow_once: false } : {}),
        }).where("id", "=", patientId).execute();
      } else {
        patientId = (await trx.insertInto("patients").values({
          national_id_hash: nidHash, national_id_enc: encrypt(input.nationalId), name: input.name, phone: input.phone, age: input.age,
        }).returning("id").executeTakeFirstOrThrow()).id;
      }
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
          price_halalas: elig.priceHalalas, discount_halalas: elig.discountHalalas, patient_id: patientId,
          status: "pending_payment", payment_status: "pending", lang: input.lang === "en" ? "en" : "ar",
          hold_expires_at: manual ? null : holdExpires, terms_version: input.policyVersion, consent_at: new Date(),
        }).returning(["id", "reference"]).executeTakeFirstOrThrow();
        await logBookingEvent(trx, {
          bookingId: row.id, type: "created", to: "pending_payment", actor: { type: "customer" },
          note: manual ? `طلب حجز بانتظار التحويل البنكي حتى ${paymentDue.toISOString()}` : `حجز مؤقت حتى ${holdExpires.toISOString()}`,
          data: { policyVersion: input.policyVersion, paymentMode: bookingCfg.paymentMode, discount: elig.discountHalalas, usedAllowOnce },
        });
        return { ...row, price: elig.priceHalalas };
      }
      throw new Error("تعذر توليد رقم حجز فريد");
    });
  } catch (e) {
    if (isExclusionViolation(e)) throw new BookingError("taken", "سبقك أحد إلى هذا الموعد، يرجى اختيار موعد آخر");
    throw e;
  }

  const returnUrl = `${appUrl()}/booking/status?ref=${encodeURIComponent(booking.reference)}&t=${encodeURIComponent(token)}`;
  if (manual || !provider) {
    await db.insertInto("payments").values({
      booking_id: booking.id, provider: MANUAL_PROVIDER, provider_ref: `bt_${booking.reference}`,
      amount_halalas: booking.price, status: "pending", method: "تحويل بنكي",
    }).execute();
    return { reference: booking.reference, token, checkoutUrl: null, statusUrl: returnUrl, holdExpires: null, paymentDue };
  }
  try {
    const checkout = await provider.createCheckout({
      bookingId: booking.id, reference: booking.reference, amountHalalas: booking.price, currency: "SAR",
      description: `${content.serviceName} — حجز ${booking.reference}`, returnUrl, expiresAt: holdExpires,
    });
    await db.insertInto("payments").values({
      booking_id: booking.id, provider: provider.id, provider_ref: checkout.providerRef,
      amount_halalas: booking.price, status: "pending", checkout_url: checkout.checkoutUrl,
    }).execute();
    return { reference: booking.reference, token, checkoutUrl: checkout.checkoutUrl, statusUrl: returnUrl, holdExpires, paymentDue: null };
  } catch (e) {
    await db.updateTable("bookings")
      .set({ status: "cancelled", cancelled_at: new Date(), payment_status: "failed", cancel_reason: "payment_init_failed", updated_at: new Date() })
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
