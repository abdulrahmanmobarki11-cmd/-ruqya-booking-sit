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

export type BookingErrorCode = "invalid" | "day_closed" | "slot_unavailable" | "day_full" | "payment_unavailable" | "too_soon" | "policy_changed" | "taken"
  | "not_enough_slots" | "duplicate_patient" | "too_many";
export interface BookingErrorData { earliestDay?: string; gapDays?: number; patientName?: string; patientIndex?: number; count?: number; max?: number }
export class BookingError extends Error {
  constructor(public code: BookingErrorCode, message: string, public data: BookingErrorData = {}) { super(message); }
}

/** رسائل أخطاء الحجز بلغة العميل. */
export function bookingErrorText(e: BookingError, lang: "ar" | "en"): string {
  const d = e.data.earliestDay ? fmtDay(e.data.earliestDay, lang) : "";
  const who = e.data.patientName ? (lang === "en" ? `${e.data.patientName}: ` : `${e.data.patientName}: `) : "";
  const M: Record<BookingErrorCode, [string, string]> = {
    invalid: ["بيانات غير صالحة", "Invalid details"],
    day_closed: ["هذا اليوم غير متاح للحجز", "This day is not open for booking"],
    slot_unavailable: ["هذا الموعد لم يعد متاحًا، يرجى اختيار موعد آخر", "This time is no longer available. Please choose another."],
    taken: ["سبقك أحد إلى هذا الموعد، يرجى اختيار موعد آخر", "Someone just booked this time. Please choose another."],
    day_full: ["اكتمل الحجز لهذا اليوم", "This day is fully booked"],
    payment_unavailable: ["تعذر الاتصال ببوابة الدفع حاليًا. لم يُحجز الموعد، يرجى المحاولة لاحقًا.", "We couldn't reach the payment provider. The appointment was not booked; please try again later."],
    policy_changed: ["تم تحديث السياسات. يرجى مراجعتها والموافقة عليها من جديد.", "Our policies were updated. Please review and accept them again."],
    not_enough_slots: [
      `لا توجد ${e.data.count ?? ""} مواعيد متتالية متاحة تبدأ من هذا الوقت. اختر وقتًا آخر أو يومًا آخر.`,
      `There aren't ${e.data.count ?? ""} consecutive appointments available from this time. Please choose another time or day.`,
    ],
    duplicate_patient: ["رقم الهوية مكرر في الطلب: لكل مريض رقم هوية مختلف.", "The same ID number is entered twice: each patient needs their own ID number."],
    too_many: [`الحد الأقصى ${e.data.max ?? ""} مرضى في الطلب الواحد.`, `A maximum of ${e.data.max ?? ""} patients per booking request.`],
    too_soon: [
      `يمكن للمريض الحجز مرة كل ${e.data.gapDays ?? ""} يومًا. أقرب تاريخ متاح له: ${d}. للاستثناء تواصل مع المنسق.`,
      `Appointments can be booked once every ${e.data.gapDays ?? ""} days. The earliest date available: ${d}. Contact the coordinator for an exception.`,
    ],
  };
  const msg = M[e.code][lang === "en" ? 1 : 0];
  return e.code === "too_soon" ? who + msg : msg;
}

function isExclusionViolation(e: unknown) {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "23P01";
}

export interface PatientInput {
  name: string;
  /** عمر المريض ورقم هويته/إقامته (يُخزَّن مشفّرًا) */
  age: number; nationalId: string;
}
export interface CreateBookingInput extends PatientInput {
  day: string; slotStart: string; phone: string; policyVersion: string;
  /** لغة العميل — تُرسل رسائله بها */
  lang?: "ar" | "en";
}
/** طلب حجز لعدة مرضى: رقم جوال واحد، ومواعيد متتالية تبدأ من slotStart، وتحويل واحد بالمجموع. */
export interface CreateGroupInput {
  day: string; slotStart: string; phone: string; policyVersion: string; lang?: "ar" | "en";
  patients: PatientInput[];
}

/** مزوّد «التحويل البنكي» اليدوي: لا بوابة، والتأكيد بقرار المنسق بعد التحقق من وصول المبلغ. */
export const MANUAL_PROVIDER = "bank_transfer";

/** حجز مريض واحد (واجهة متوافقة مع السابق). */
export async function createBooking(input: CreateBookingInput) {
  const { name, age, nationalId, ...rest } = input;
  return createBookingGroup({ ...rest, patients: [{ name, age, nationalId }] });
}

/**
 * ينشئ طلب حجز (لمريض أو أكثر) بانتظار الدفع.
 * الحماية من الحجز المزدوج:
 *  - التحقق من التوفر يُعاد حسابه على الخادم من الإعدادات الحالية.
 *  - قفل استشاري لكل مريض (قاعدة الفاصل بين الزيارات) ولكل يوم (الحد اليومي) داخل المعاملة.
 *  - قيد EXCLUDE في قاعدة البيانات يمنع أي تداخل زمني حتى عند التزامن.
 */
export async function createBookingGroup(input: CreateGroupInput) {
  const n = input.patients.length;
  if (!isValidDay(input.day) || n < 1) throw new BookingError("invalid", "بيانات غير صالحة");
  const [bookingCfg, content, scheduleCfg] = await Promise.all([getSetting("booking"), getSetting("content"), getSetting("schedule")]);
  if (n > bookingCfg.maxPatientsPerBooking) throw new BookingError("too_many", "عدد المرضى أكبر من المسموح", { max: bookingCfg.maxPatientsPerBooking });
  const hashes = input.patients.map((p) => blindIndex(p.nationalId));
  if (new Set(hashes).size !== n) throw new BookingError("duplicate_patient", "رقم الهوية مكرر في الطلب");
  await releaseExpiredHolds();
  if (!(await isDayBookable(input.day))) throw new BookingError("day_closed", "هذا اليوم غير متاح للحجز");
  if (input.policyVersion !== content.policyVersion) {
    throw new BookingError("policy_changed", "تم تحديث السياسات. يرجى مراجعتها والموافقة عليها من جديد.");
  }
  const manual = bookingCfg.paymentMode !== "online";
  if (!manual && n > 1) throw new BookingError("invalid", "الدفع الإلكتروني متاح لحجز مريض واحد فقط");

  // المواعيد المتتالية: الموعد المختار والذي يليه مباشرة داخل الفترة نفسها، وكلها متاحة.
  const { slots } = await getDaySlots(input.day);
  const sorted = [...slots].sort((a, b) => a.start.localeCompare(b.start));
  const wanted = new Date(input.slotStart).getTime();
  const idx = sorted.findIndex((s) => new Date(s.start).getTime() === wanted);
  const chosen = idx < 0 ? [] : sorted.slice(idx, idx + n);
  if (chosen.length < n || chosen.some((s) => s.state !== "available" || s.periodKey !== chosen[0].periodKey)) {
    if (n === 1) throw new BookingError("slot_unavailable", "هذا الموعد لم يعد متاحًا، يرجى اختيار موعد آخر");
    throw new BookingError("not_enough_slots", "لا توجد مواعيد متتالية كافية من هذا الوقت", { count: n });
  }

  const provider = manual ? null : getProvider(); // يرمي خطأ إن كان المزوّد غير صالح لهذه البيئة
  const siteUrl = appUrl(); // قبل الحفظ: إن كان الإعداد ناقصًا لا يُنشأ حجز معلّق بلا رابط
  const token = randomToken(24);
  const holdExpires = new Date(Date.now() + bookingCfg.holdMinutes * 60000);
  // المهلة 6 ساعات افتراضيًا من مشاركة الحساب البنكي (تظهر فور إرسال الطلب)، ولا تتجاوز وقت أول موعد.
  const paymentDue = new Date(Math.min(Date.now() + bookingCfg.manualPaymentHours * 3600_000, new Date(chosen[0].start).getTime()));

  let created: { id: string; reference: string; price: number }[];
  try {
    created = await db.transaction().execute(async (trx) => {
      // قفل لكل مريض (بترتيب ثابت لتجنّب التعارض) ثم لكل يوم
      for (const h of [...hashes].sort()) await sql`SELECT pg_advisory_xact_lock(hashtext(${"patient:" + h}))`.execute(trx);
      await sql`SELECT pg_advisory_xact_lock(hashtext(${"booking-day:" + input.day}))`.execute(trx);

      const { count } = await trx.selectFrom("bookings").select((eb) => eb.fn.countAll<string>().as("count"))
        .where("day", "=", input.day).where("status", "in", SLOT_OCCUPYING).executeTakeFirstOrThrow();
      if (Number(count) + n > scheduleCfg.dailyLimit) throw new BookingError("day_full", "اكتمل الحجز لهذا اليوم");

      // أهلية كل مريض (الفاصل بين الزيارات، الخصم، الاستثناء)
      const plans = [];
      for (let i = 0; i < n; i++) {
        const p = input.patients[i];
        const elig = await eligibilityFor(hashes[i], trx);
        let usedAllowOnce = false;
        const gap = await checkGap(elig.patient?.id ?? null, input.day, elig.gapDays, trx);
        if (!gap.ok) {
          if (elig.allowOnce) usedAllowOnce = true;
          else {
            const earliest = addDays(gap.conflictDay, elig.gapDays);
            const ed = earliest > input.day ? earliest : addDays(input.day, 1);
            throw new BookingError("too_soon", `يمكن للمريض الحجز مرة كل ${elig.gapDays} يومًا. أقرب تاريخ متاح له: ${formatDayAr(ed)}.`,
              { earliestDay: ed, gapDays: elig.gapDays, patientName: n > 1 ? p.name : undefined, patientIndex: i });
          }
        }
        plans.push({ p, elig, usedAllowOnce });
      }

      const refs: string[] = [];
      while (refs.length < n) {
        const r = bookingReference();
        if (refs.includes(r)) continue;
        const exists = await trx.selectFrom("bookings").select("id").where("reference", "=", r).executeTakeFirst();
        if (!exists) refs.push(r);
      }
      const total = plans.reduce((a, x) => a + x.elig.priceHalalas, 0);
      const group = await trx.insertInto("booking_groups").values({
        lead_reference: refs[0], contact_phone: input.phone, lang: input.lang === "en" ? "en" : "ar",
        patient_count: n, total_halalas: total, payment_due_at: manual ? paymentDue : null, access_token_enc: encrypt(token),
      }).returning("id").executeTakeFirstOrThrow();

      const out: { id: string; reference: string; price: number }[] = [];
      for (let i = 0; i < n; i++) {
        const { p, elig, usedAllowOnce } = plans[i];
        const slot = chosen[i];
        // ملف المريض: يُنشأ أول مرة، وتُحدَّث بياناته عند كل حجز
        let patientId = elig.patient?.id ?? null;
        if (patientId) {
          await trx.updateTable("patients").set({
            name: p.name, phone: input.phone, age: p.age, updated_at: new Date(), ...(usedAllowOnce ? { allow_once: false } : {}),
          }).where("id", "=", patientId).execute();
        } else {
          patientId = (await trx.insertInto("patients").values({
            national_id_hash: hashes[i], national_id_enc: encrypt(p.nationalId), name: p.name, phone: input.phone, age: p.age,
          }).returning("id").executeTakeFirstOrThrow()).id;
        }
        const row = await trx.insertInto("bookings").values({
          reference: refs[i], access_token_hash: sha256(token), customer_name: p.name, customer_phone: input.phone,
          patient_age: p.age, national_id_enc: encrypt(p.nationalId), national_id_hash: hashes[i],
          payment_due_at: manual ? paymentDue : null, group_id: group.id, payment_stage: manual ? "awaiting_transfer" : null,
          day: input.day, slot_start: slot.start, slot_end: slot.end, period_key: slot.periodKey,
          price_halalas: elig.priceHalalas, discount_halalas: elig.discountHalalas, patient_id: patientId,
          status: "pending_payment", payment_status: "pending", lang: input.lang === "en" ? "en" : "ar",
          hold_expires_at: manual ? null : holdExpires, terms_version: input.policyVersion, consent_at: new Date(),
        }).returning(["id", "reference"]).executeTakeFirstOrThrow();
        await logBookingEvent(trx, {
          bookingId: row.id, type: "created", to: "pending_payment", actor: { type: "customer" },
          note: (manual ? `طلب حجز بانتظار التحويل البنكي حتى ${paymentDue.toISOString()}` : `حجز مؤقت حتى ${holdExpires.toISOString()}`)
            + (n > 1 ? ` — ضمن طلب ${refs[0]} (${n} مرضى)` : ""),
          data: { policyVersion: input.policyVersion, paymentMode: bookingCfg.paymentMode, discount: elig.discountHalalas, usedAllowOnce, group: refs[0], groupSize: n },
        });
        out.push({ ...row, price: elig.priceHalalas });
      }
      return out;
    });
  } catch (e) {
    if (isExclusionViolation(e)) throw new BookingError("taken", "سبقك أحد إلى هذا الموعد، يرجى اختيار موعد آخر");
    throw e;
  }

  const lead = created[0];
  const returnUrl = `${siteUrl}/booking/status?ref=${encodeURIComponent(lead.reference)}&t=${encodeURIComponent(token)}`;
  const base = { reference: lead.reference, references: created.map((c) => c.reference), token, statusUrl: returnUrl };
  if (manual || !provider) {
    await db.insertInto("payments").values(created.map((b) => ({
      booking_id: b.id, provider: MANUAL_PROVIDER, provider_ref: `bt_${b.reference}`,
      amount_halalas: b.price, status: "pending" as const, method: "تحويل بنكي",
    }))).execute();
    return { ...base, checkoutUrl: null, holdExpires: null, paymentDue };
  }
  try {
    const checkout = await provider.createCheckout({
      bookingId: lead.id, reference: lead.reference, amountHalalas: lead.price, currency: "SAR",
      description: `${content.serviceName} — حجز ${lead.reference}`, returnUrl, expiresAt: holdExpires,
    });
    await db.insertInto("payments").values({
      booking_id: lead.id, provider: provider.id, provider_ref: checkout.providerRef,
      amount_halalas: lead.price, status: "pending", checkout_url: checkout.checkoutUrl,
    }).execute();
    return { ...base, checkoutUrl: checkout.checkoutUrl, holdExpires, paymentDue: null };
  } catch (e) {
    await db.updateTable("bookings")
      .set({ status: "cancelled", cancelled_at: new Date(), payment_status: "failed", cancel_reason: "payment_init_failed", updated_at: new Date() })
      .where("id", "=", lead.id).execute();
    await logBookingEvent(db, {
      bookingId: lead.id, type: "payment_init_failed", from: "pending_payment", to: "cancelled", actor: { type: "system" },
      note: "تعذر إنشاء جلسة الدفع لدى المزوّد", data: { error: (e as Error).message.slice(0, 200) },
    });
    throw new BookingError("payment_unavailable", "تعذر الاتصال ببوابة الدفع حاليًا. لم يُحجز الموعد، يرجى المحاولة لاحقًا.");
  }
}

/** كل حجوزات الطلب نفسه (مرتبة بالوقت)؛ للحجز القديم بلا طلب: الحجز وحده. */
export async function groupBookingsOf(b: { id: string; group_id: string | null }) {
  if (!b.group_id) return db.selectFrom("bookings").selectAll().where("id", "=", b.id).execute();
  return db.selectFrom("bookings").selectAll().where("group_id", "=", b.group_id).orderBy("slot_start").execute();
}

/** جلب حجز للعميل برقم الحجز ورمز الوصول السري (المرسل في رابط العودة فقط). */
export async function getBookingForCustomer(reference: string, token: string) {
  const b = await db.selectFrom("bookings").selectAll().where("reference", "=", reference).executeTakeFirst();
  if (!b || b.access_token_hash !== sha256(token)) return null;
  return b;
}
