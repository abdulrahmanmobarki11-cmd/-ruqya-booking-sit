import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { setupTestDb, resetTables, closeDb } from "./setup-db";
import { createBooking, BookingError } from "@/lib/booking/service";
import { getDaySlots, releaseExpiredHolds } from "@/lib/booking/availability";
import { syncPayment } from "@/lib/payments/sync";
import { mockProvider, signMock } from "@/lib/payments/mock";
import { addDays, riyadhDay, weekday } from "@/lib/time";
import { DEFAULT_CONTENT } from "@/lib/content-defaults";
import { markBookingPaid, markBookingUnpaid, ManualPaymentError } from "@/lib/booking/manual-payment";
import { decrypt } from "@/lib/crypto";

function nextWorkday(offset = 2) {
  let d = addDays(riyadhDay(), offset);
  while (![0, 1, 2, 3].includes(weekday(d))) d = addDays(d, 1);
  return d;
}
const base = { name: "عميل اختبار تجريبي", phone: "966500000001", policyVersion: DEFAULT_CONTENT.policyVersion, age: 30, nationalId: "1000000001" };

beforeAll(async () => { await setupTestDb(); });
afterAll(async () => { await closeDb(); });
beforeEach(async () => { await resetTables(); });

async function openDay(day: string) { await getDb().insertInto("open_days").values({ day }).execute(); }
async function firstSlot(day: string) { return (await getDaySlots(day)).slots.find((s) => s.state === "available")!; }

describe("الحجز", () => {
  beforeEach(setOnline);
  it("يرفض يومًا لم يفتحه المدير", async () => {
    const day = nextWorkday();
    await expect(createBooking({ ...base, day, slotStart: new Date().toISOString() })).rejects.toMatchObject({ code: "day_closed" });
  });

  it("يرفض يومًا ضمن إجازة حتى لو كان مفتوحًا", async () => {
    const day = nextWorkday();
    await openDay(day);
    await getDb().insertInto("vacations").values({ start_date: day, end_date: day, title: "إجازة" }).execute();
    await expect(createBooking({ ...base, day, slotStart: new Date().toISOString() })).rejects.toBeInstanceOf(BookingError);
  });

  it("الحجز المتزامن لنفس الموعد: ينجح واحد فقط (قيد قاعدة البيانات)", async () => {
    const day = nextWorkday();
    await openDay(day);
    const slot = await firstSlot(day);
    const results = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => createBooking({ ...base, phone: `96650000010${i}`, nationalId: `100000010${i}`, day, slotStart: slot.start })));
    expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
    const rows = await getDb().selectFrom("bookings").selectAll().where("slot_start", "=", new Date(slot.start)).where("status", "=", "pending_payment").execute();
    expect(rows.length).toBe(1);
  });

  it("قيد EXCLUDE يمنع التداخل حتى بإدخال مباشر", async () => {
    const day = nextWorkday();
    const s = new Date(`${day}T15:00:00Z`);
    const mk = (offsetMin: number, ref: string) => getDb().insertInto("bookings").values({
      reference: ref, access_token_hash: "x", customer_name: "a", customer_phone: "1", day, slot_start: new Date(s.getTime() + offsetMin * 60000),
      slot_end: new Date(s.getTime() + (offsetMin + 10) * 60000), period_key: "isha", price_halalas: 15000, status: "confirmed", payment_status: "paid",
      terms_version: "1", consent_at: new Date(),
    }).execute();
    await mk(0, "A");
    await expect(mk(5, "B")).rejects.toMatchObject({ code: "23P01" });
    await mk(10, "C"); // متجاور مسموح
  });

  it("الحجز المؤقت يمنع الموعد ثم يتحرر عند انتهاء المهلة", async () => {
    const day = nextWorkday();
    await openDay(day);
    const slot = await firstSlot(day);
    await createBooking({ ...base, day, slotStart: slot.start });
    expect((await getDaySlots(day)).slots.find((s) => s.start === slot.start)!.state).toBe("held");
    await getDb().updateTable("bookings").set({ hold_expires_at: new Date(Date.now() - 1000) }).execute();
    expect(await releaseExpiredHolds()).toBe(1);
    expect((await getDaySlots(day)).slots.find((s) => s.start === slot.start)!.state).toBe("available");
  });

  it("الإغلاق الإداري للفترة يمنع الحجز", async () => {
    const day = nextWorkday();
    await openDay(day);
    const slot = await firstSlot(day);
    await getDb().insertInto("closures").values({ kind: "period", day, period_key: slot.periodKey, reason: "اختبار" }).execute();
    await expect(createBooking({ ...base, day, slotStart: slot.start })).rejects.toMatchObject({ code: "slot_unavailable" });
  });

  it("يرفض نسخة سياسة قديمة", async () => {
    const day = nextWorkday();
    await openDay(day);
    const slot = await firstSlot(day);
    await expect(createBooking({ ...base, policyVersion: "0", day, slotStart: slot.start })).rejects.toBeInstanceOf(BookingError);
  });
});

describe("رمضان بعد منتصف الليل", () => {
  beforeEach(setOnline);
  it("حجز موعد 1:xx ليلًا يُنسب للمساء ويُمنع تكراره", async () => {
    const day = "2027-02-20";
    await openDay(day);
    const { slots } = await getDaySlots(day);
    const late = slots.filter((s) => s.startMinutes > 24 * 60 && s.state === "available").at(-1)!;
    expect(late).toBeTruthy();
    await createBooking({ ...base, day, slotStart: late.start });
    expect((await getDaySlots(day)).slots.find((s) => s.start === late.start)!.state).toBe("held");
    await expect(createBooking({ ...base, phone: "966500000077", nationalId: "2000000077", day, slotStart: late.start })).rejects.toMatchObject({ code: "slot_unavailable" });
    const b = await getDb().selectFrom("bookings").select(["day", "period_key"]).executeTakeFirstOrThrow();
    expect(b).toEqual({ day, period_key: "ramadan" });
  });
});

async function setOnline() {
  await getDb().insertInto("settings").values({ key: "booking", value: JSON.stringify({ paymentMode: "online" }) })
    .onConflict((oc) => oc.column("key").doUpdateSet({ value: JSON.stringify({ paymentMode: "online" }) })).execute();
}

describe("الدفع الإلكتروني (عند تفعيله)", () => {
  beforeEach(setOnline);
  async function book() {
    const day = nextWorkday();
    await openDay(day);
    const slot = await firstSlot(day);
    const r = await createBooking({ ...base, day, slotStart: slot.start });
    const p = await getDb().selectFrom("payments").selectAll().executeTakeFirstOrThrow();
    return { r, p, day, slot };
  }

  it("لا يتأكد الحجز بلا دفع لدى المزوّد (العودة ليست دليلًا)", async () => {
    const { p } = await book();
    expect(await syncPayment("mock", p.provider_ref, "reconcile")).toBe("still_pending");
    const b = await getDb().selectFrom("bookings").select("status").executeTakeFirstOrThrow();
    expect(b.status).toBe("pending_payment");
  });

  it("يتأكد بعد تأكيد المزوّد، والمعالجة متكررة الأمان", async () => {
    const { p } = await book();
    await getDb().updateTable("mock_provider_invoices").set({ status: "paid" }).execute();
    expect(await syncPayment("mock", p.provider_ref, "webhook")).toBe("confirmed");
    expect(await syncPayment("mock", p.provider_ref, "webhook")).toBe("no_change");
    const b = await getDb().selectFrom("bookings").select(["status", "payment_status", "hold_expires_at"]).executeTakeFirstOrThrow();
    expect(b).toMatchObject({ status: "confirmed", payment_status: "paid", hold_expires_at: null });
    const n = await getDb().selectFrom("notifications").selectAll().execute();
    expect(n).toHaveLength(1);
    expect(n[0].status).toBe("pending_setup"); // واتساب غير مفعّل: لا ادعاء إرسال
  });

  it("فشل الدفع يعيد الموعد", async () => {
    const { p, day, slot } = await book();
    await getDb().updateTable("mock_provider_invoices").set({ status: "failed" }).execute();
    expect(await syncPayment("mock", p.provider_ref, "webhook")).toBe("failed");
    expect((await getDaySlots(day)).slots.find((s) => s.start === slot.start)!.state).toBe("available");
  });

  it("عدم تطابق المبلغ يمنع التأكيد", async () => {
    const { p } = await book();
    await getDb().updateTable("mock_provider_invoices").set({ status: "paid", amount_halalas: 100 }).execute();
    expect(await syncPayment("mock", p.provider_ref, "webhook")).toBe("mismatch");
    const b = await getDb().selectFrom("bookings").select(["status", "needs_review"]).executeTakeFirstOrThrow();
    expect(b).toMatchObject({ status: "pending_payment", needs_review: true });
  });

  it("دفع متأخر بعد حجز الموعد لغيره ← يحتاج مراجعة ولا يتداخل", async () => {
    const { p, day, slot } = await book();
    await getDb().updateTable("bookings").set({ hold_expires_at: new Date(Date.now() - 1000) }).execute();
    await releaseExpiredHolds();
    await createBooking({ ...base, phone: "966500000099", nationalId: "2000000099", day, slotStart: slot.start });
    await getDb().updateTable("mock_provider_invoices").set({ status: "paid" }).where("id", "=", p.provider_ref).execute();
    expect(await syncPayment("mock", p.provider_ref, "webhook")).toBe("paid_late_needs_review");
    const first = await getDb().selectFrom("bookings").selectAll().where("id", "=", p.booking_id).executeTakeFirstOrThrow();
    expect(first).toMatchObject({ status: "cancelled", payment_status: "paid", needs_review: true });
  });

  it("دفع متأخر والموعد ما يزال شاغرًا ← يُعاد تأكيده", async () => {
    const { p } = await book();
    await getDb().updateTable("bookings").set({ hold_expires_at: new Date(Date.now() - 1000) }).execute();
    await releaseExpiredHolds();
    await getDb().updateTable("mock_provider_invoices").set({ status: "paid" }).execute();
    expect(await syncPayment("mock", p.provider_ref, "webhook")).toBe("paid_late_reactivated");
  });

  it("الاسترداد الجزئي ثم الكلي يحدّث الحالات من المزوّد", async () => {
    const { p } = await book();
    await getDb().updateTable("mock_provider_invoices").set({ status: "paid" }).execute();
    await syncPayment("mock", p.provider_ref, "webhook");
    expect((await mockProvider.refund({ providerRef: p.provider_ref, providerPaymentId: null, amountHalalas: 5000 })).status).toBe("succeeded");
    expect(await syncPayment("mock", p.provider_ref, "admin")).toBe("refund_updated");
    expect((await getDb().selectFrom("payments").select("status").executeTakeFirstOrThrow()).status).toBe("partially_refunded");
    expect((await mockProvider.refund({ providerRef: p.provider_ref, providerPaymentId: null, amountHalalas: 20000 })).status).toBe("failed");
    await mockProvider.refund({ providerRef: p.provider_ref, providerPaymentId: null, amountHalalas: 10000 });
    await syncPayment("mock", p.provider_ref, "admin");
    expect((await getDb().selectFrom("payments").select(["status", "refunded_halalas"]).executeTakeFirstOrThrow())).toMatchObject({ status: "refunded", refunded_halalas: 15000 });
  });

  it("توقيع الإشعار: يُقبل الصحيح ويُرفض المزوّر", async () => {
    const body = JSON.stringify({ id: "evt_1", type: "payment_paid", invoice_id: "x" });
    const good = await mockProvider.verifyWebhook({ headers: new Headers({ "x-mock-signature": signMock(body) }), rawBody: body });
    const bad = await mockProvider.verifyWebhook({ headers: new Headers({ "x-mock-signature": "0".repeat(64) }), rawBody: body });
    expect(good.authentic).toBe(true);
    expect(bad.authentic).toBe(false);
  });
});

describe("التحويل البنكي (الوضع الافتراضي)", () => {
  async function bookManual(extra: Partial<typeof base> = {}) {
    const day = nextWorkday();
    await getDb().insertInto("open_days").values({ day }).onConflict((oc) => oc.column("day").doNothing()).execute();
    const slot = await firstSlot(day);
    const r = await createBooking({ ...base, ...extra, day, slotStart: slot.start });
    const b = await getDb().selectFrom("bookings").selectAll().where("reference", "=", r.reference).executeTakeFirstOrThrow();
    return { r, b, day, slot };
  }

  it("يُسجَّل الطلب بانتظار الدفع بمهلة 6 ساعات دون صفحة دفع ودون إلغاء آلي", async () => {
    const { r, b } = await bookManual();
    expect(r.checkoutUrl).toBeNull();
    expect(r.statusUrl).toContain("/booking/status?ref=");
    expect(b.status).toBe("pending_payment");
    expect(b.hold_expires_at).toBeNull();
    const hours = (b.payment_due_at!.getTime() - Date.now()) / 3600_000;
    expect(hours).toBeGreaterThan(5.9); expect(hours).toBeLessThanOrEqual(6);
    expect(await releaseExpiredHolds()).toBe(0);
    const p = await getDb().selectFrom("payments").selectAll().executeTakeFirstOrThrow();
    expect(p).toMatchObject({ provider: "bank_transfer", status: "pending" });
  });

  it("بيانات المريض: العمر محفوظ والهوية مشفّرة", async () => {
    const { b } = await bookManual();
    expect(b.patient_age).toBe(30);
    expect(b.national_id_enc).not.toContain("1000000001");
    expect(decrypt(b.national_id_enc!)).toBe("1000000001");
    expect(b.national_id_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("«تم الدفع» يؤكد الحجز ويسجل رسالة التأكيد", async () => {
    const { b } = await bookManual();
    const r = await markBookingPaid(b.id, null, "TRX-123");
    expect(r?.status).toBe("pending_setup"); // واتساب غير مفعّل: لا ادعاء إرسال
    const after = await getDb().selectFrom("bookings").select(["status", "payment_status", "payment_due_at"]).where("id", "=", b.id).executeTakeFirstOrThrow();
    expect(after).toMatchObject({ status: "confirmed", payment_status: "paid", payment_due_at: null });
    const n = await getDb().selectFrom("notifications").selectAll().where("booking_id", "=", b.id).execute();
    expect(n.map((x) => x.kind)).toEqual(["confirmation"]);
    expect(n[0].body).toContain(b.reference);
    expect(n[0].body).toContain("ربع ساعة");
    await expect(markBookingPaid(b.id, null, null)).rejects.toBeInstanceOf(ManualPaymentError);
  });

  it("«لم يدفع» يلغي الموعد ويتيحه لغيره ويسجل رسالة الإلغاء", async () => {
    const { b, day, slot } = await bookManual();
    expect((await getDaySlots(day)).slots.find((s) => s.start === slot.start)!.state).toBe("held");
    await markBookingUnpaid(b.id, null);
    const after = await getDb().selectFrom("bookings").select(["status", "cancel_reason"]).where("id", "=", b.id).executeTakeFirstOrThrow();
    expect(after).toEqual({ status: "cancelled", cancel_reason: "unpaid_deadline" });
    expect((await getDaySlots(day)).slots.find((s) => s.start === slot.start)!.state).toBe("available");
    const n = await getDb().selectFrom("notifications").select(["kind", "body"]).where("booking_id", "=", b.id).executeTakeFirstOrThrow();
    expect(n.kind).toBe("cancellation");
    expect(n.body).toContain("لعدم السداد");
  });

  it("حد الحجوزات النشطة لنفس رقم الهوية", async () => {
    const day = nextWorkday();
    await openDay(day);
    const slots = (await getDaySlots(day)).slots.filter((s) => s.state === "available");
    await createBooking({ ...base, day, slotStart: slots[0].start });
    await createBooking({ ...base, day, slotStart: slots[1].start });
    await expect(createBooking({ ...base, day, slotStart: slots[2].start })).rejects.toBeInstanceOf(BookingError);
  });
});
