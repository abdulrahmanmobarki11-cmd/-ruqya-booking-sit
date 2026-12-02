import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { setupTestDb, resetTables, closeDb } from "./setup-db";
import { createBooking, BookingError } from "@/lib/booking/service";
import { getCalendar, getDaySlots, releaseExpiredHolds } from "@/lib/booking/availability";
import { syncPayment } from "@/lib/payments/sync";
import { mockProvider, signMock } from "@/lib/payments/mock";
import { addDays, riyadhDay, weekday } from "@/lib/time";
import { DEFAULT_CONTENT } from "@/lib/content-defaults";
import { markBookingPaid, markBookingUnpaid, ManualPaymentError } from "@/lib/booking/manual-payment";
import { decrypt } from "@/lib/crypto";
import { addDays as add } from "@/lib/time";
import { setVisitStage } from "@/lib/booking/visit";

function nextWorkday(offset = 2) {
  let d = addDays(riyadhDay(), offset);
  while (![0, 1, 2, 3].includes(weekday(d))) d = addDays(d, 1);
  return d;
}
/** تأكيد بلا إيصال في الاختبارات القديمة: يتطلب سببًا استثنائيًا يُسجَّل */
const EX = { exceptionReason: "اختبار آلي: تأكيد بلا إيصال" };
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

  it("السبت لا يُحجز ولا يُعرض حتى لو وُجد في الأيام المفتوحة", async () => {
    let sat = addDays(riyadhDay(), 2);
    while (weekday(sat) !== 6) sat = addDays(sat, 1);
    await openDay(sat);
    const { slots } = await getDaySlots(sat);
    expect(slots.length).toBeGreaterThan(0);
    await expect(createBooking({ ...base, day: sat, slotStart: slots[0].start })).rejects.toMatchObject({ code: "day_closed" });
    const cal = await getCalendar();
    expect(cal.days.find((x) => x.day === sat)?.state).not.toBe("open");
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
    const day = "2027-02-21"; // أحد في رمضان (السبت لا يُفتح للحجز)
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
    const r = await markBookingPaid(b.id, null, "TRX-123", EX);
    expect(r?.status).toBe("pending_setup"); // واتساب غير مفعّل: لا ادعاء إرسال
    const after = await getDb().selectFrom("bookings").select(["status", "payment_status", "payment_due_at"]).where("id", "=", b.id).executeTakeFirstOrThrow();
    expect(after).toMatchObject({ status: "confirmed", payment_status: "paid", payment_due_at: null });
    const n = await getDb().selectFrom("notifications").selectAll().where("booking_id", "=", b.id).execute();
    expect(n.map((x) => x.kind)).toEqual(["confirmation"]);
    expect(n[0].body).toContain(b.reference);
    expect(n[0].body).toContain("ربع ساعة");
    await expect(markBookingPaid(b.id, null, null, EX)).rejects.toBeInstanceOf(ManualPaymentError);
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


});

describe("ملف المريض والفاصل بين الزيارات", () => {
  let actor = { id: "", name: "منسق اختبار" };
  beforeAll(async () => {
    const u = await getDb().insertInto("users").values({ email: `t${Date.now()}@test.local`, name: "منسق اختبار", role: "coordinator", password_hash: "x" })
      .returning("id").executeTakeFirstOrThrow();
    actor = { id: u.id, name: "منسق اختبار" };
  });
  afterAll(async () => { await getDb().deleteFrom("users").where("id", "=", actor.id).execute(); });
  async function openDays(...ds: string[]) { for (const d of ds) await getDb().insertInto("open_days").values({ day: d }).onConflict((oc) => oc.column("day").doNothing()).execute(); }
  const firstFree = async (d: string) => (await getDaySlots(d)).slots.find((x) => x.state === "available")!;
  const d0 = () => nextWorkday(2);
  // السبت لا يُفتح للحجز: نتجاوزه في الأيام المحسوبة بالإزاحة
  const addNoSat = (d: string, n: number) => { let x = add(d, n); while (weekday(x) === 6) x = add(x, 1); return x; };

  it("يُنشأ ملف المريض عند أول حجز، ويُمنع حجز آخر قبل 13 يومًا", async () => {
    const a = d0(), b = add(a, 7), c = add(a, 14);
    await openDays(a, b, c);
    await createBooking({ ...base, day: a, slotStart: (await firstFree(a)).start });
    const p = await getDb().selectFrom("patients").selectAll().executeTakeFirstOrThrow();
    expect(p.name).toBe(base.name);
    await expect(createBooking({ ...base, day: b, slotStart: (await firstFree(b)).start })).rejects.toMatchObject({ code: "too_soon" });
    await createBooking({ ...base, day: c, slotStart: (await firstFree(c)).start }); // 14 ≥ 13
  });

  it("الإلغاء وعدم الحضور لا يحتسبان زيارة", async () => {
    const a = d0(), b = addNoSat(a, 3);
    await openDays(a, b);
    await createBooking({ ...base, day: a, slotStart: (await firstFree(a)).start });
    const bk = await getDb().selectFrom("bookings").select("id").executeTakeFirstOrThrow();
    await markBookingUnpaid(bk.id, null);
    await createBooking({ ...base, day: b, slotStart: (await firstFree(b)).start });
  });

  it("الخصم يخفض السعر ويفرض 30 يومًا، والاستثناء الأسبوعي يتقدّم عليه", async () => {
    const a = d0(), b = add(a, 14), c = add(a, 7);
    await openDays(a, b, c);
    await createBooking({ ...base, day: a, slotStart: (await firstFree(a)).start });
    await getDb().updateTable("patients").set({ discount_halalas: 5000 }).execute();
    await expect(createBooking({ ...base, day: b, slotStart: (await firstFree(b)).start })).rejects.toMatchObject({ code: "too_soon" });
    await getDb().updateTable("patients").set({ min_gap_days: 7 }).execute();
    await createBooking({ ...base, day: c, slotStart: (await firstFree(c)).start });
    const last = await getDb().selectFrom("bookings").select(["price_halalas", "discount_halalas"]).where("day", "=", c).executeTakeFirstOrThrow();
    expect(last).toEqual({ price_halalas: 10000, discount_halalas: 5000 });
    const pay = await getDb().selectFrom("payments").innerJoin("bookings", "bookings.id", "payments.booking_id").select("payments.amount_halalas").where("bookings.day", "=", c).executeTakeFirstOrThrow();
    expect(pay.amount_halalas).toBe(10000);
  });

  it("السماح بحجز مرة واحدة خارج القاعدة يُستهلك بعد استخدامه", async () => {
    const a = d0(), b = addNoSat(a, 2), c = addNoSat(b, 2);
    await openDays(a, b, c);
    await createBooking({ ...base, day: a, slotStart: (await firstFree(a)).start });
    await getDb().updateTable("patients").set({ allow_once: true }).execute();
    await createBooking({ ...base, day: b, slotStart: (await firstFree(b)).start });
    expect((await getDb().selectFrom("patients").select("allow_once").executeTakeFirstOrThrow()).allow_once).toBe(false);
    await expect(createBooking({ ...base, day: c, slotStart: (await firstFree(c)).start })).rejects.toMatchObject({ code: "too_soon" });
  });

  it("كشف الحضور: السيارة ← الصالة ← الشيخ ← انتهى، وغائب، وتراجع", async () => {
    const a = d0();
    await openDays(a);
    await createBooking({ ...base, day: a, slotStart: (await firstFree(a)).start });
    const bk = await getDb().selectFrom("bookings").select("id").executeTakeFirstOrThrow();
    await expect(setVisitStage(bk.id, "car", actor)).rejects.toThrow(); // غير مدفوع بعد
    await markBookingPaid(bk.id, null, null, EX);
    for (const st of ["car", "hall", "sheikh"] as const) {
      await setVisitStage(bk.id, st, actor);
      expect((await getDb().selectFrom("bookings").select("visit_stage").executeTakeFirstOrThrow()).visit_stage).toBe(st);
    }
    await setVisitStage(bk.id, "done", actor);
    expect(await getDb().selectFrom("bookings").select(["status", "visit_stage"]).executeTakeFirstOrThrow()).toEqual({ status: "completed", visit_stage: "done" });
    await setVisitStage(bk.id, "reset", actor);
    await setVisitStage(bk.id, "absent", actor);
    expect((await getDb().selectFrom("bookings").select("status").executeTakeFirstOrThrow()).status).toBe("no_show");
  });

  it("الإلغاء يسجّل وقت الإلغاء", async () => {
    const a = d0();
    await openDays(a);
    await createBooking({ ...base, day: a, slotStart: (await firstFree(a)).start });
    const bk = await getDb().selectFrom("bookings").select("id").executeTakeFirstOrThrow();
    await markBookingUnpaid(bk.id, null);
    expect((await getDb().selectFrom("bookings").select("cancelled_at").executeTakeFirstOrThrow()).cancelled_at).toBeInstanceOf(Date);
  });
});

describe("لغة العميل", () => {
  it("من حجز بالإنجليزية تصله رسائل التأكيد والإلغاء بالإنجليزية", async () => {
    const day = nextWorkday(2), day2 = nextWorkday(20);
    await getDb().insertInto("open_days").values([{ day }, { day: day2 }]).onConflict((oc) => oc.column("day").doNothing()).execute();
    const s1 = (await getDaySlots(day)).slots.find((x) => x.state === "available")!;
    await createBooking({ ...base, lang: "en", day, slotStart: s1.start });
    const b = await getDb().selectFrom("bookings").select(["id", "lang"]).executeTakeFirstOrThrow();
    expect(b.lang).toBe("en");
    await markBookingPaid(b.id, null, null, EX);
    const n = await getDb().selectFrom("notifications").select("body").where("booking_id", "=", b.id).executeTakeFirstOrThrow();
    expect(n.body).toContain("Your booking is confirmed");
    expect(n.body).toContain("Please arrive 15 minutes before");
    expect(n.body).toContain("Location: https://maps.app.goo.gl/");
    expect(n.body).toMatch(/AH/);

    const s2 = (await getDaySlots(day2)).slots.find((x) => x.state === "available")!;
    await createBooking({ ...base, nationalId: "2000000055", day: day2, slotStart: s2.start }); // عربي افتراضيًا
    const b2 = await getDb().selectFrom("bookings").select(["id", "lang"]).where("day", "=", day2).executeTakeFirstOrThrow();
    expect(b2.lang).toBe("ar");
    await markBookingUnpaid(b2.id, null);
    const n2 = await getDb().selectFrom("notifications").select("body").where("booking_id", "=", b2.id).executeTakeFirstOrThrow();
    expect(n2.body).toContain("لعدم السداد");
  });
});

import os from "node:os";
import path from "node:path";
import { createBookingGroup } from "@/lib/booking/service";
import { submitReceipt as submitReceiptRaw, readReceiptFile, markTransferred, ReceiptInputError } from "@/lib/payments/receipts";
import { ReceiptTypeError } from "@/lib/payments/receipt-file";
import { rejectReceipt } from "@/lib/booking/manual-payment";
const todayR = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
type SR = Parameters<typeof submitReceiptRaw>[0];
const submitReceipt = (o: Pick<SR, "bookingId" | "file" | "by"> & Partial<SR>) =>
  submitReceiptRaw({ filename: "receipt.pdf", declaredMime: "application/pdf", payerName: "محوّل تجريبي", transferDate: todayR(), acknowledged: true, ...o });
import { setCaseNote, readCaseNote } from "@/lib/booking/case-note";
import { buildBookingMessage } from "@/lib/notifications/notify";
import { makePdf, pdfDate, riyadhStamp } from "./pdf";

describe("طلب لعدة مرضى + الإيصال + ملاحظة الحالة", () => {
  const IBAN = "SA2380000000123456789012"; // تجريبي
  const people = [
    { name: "مريض أول تجريبي", age: 30, nationalId: "1000000101" },
    { name: "مريض ثاني تجريبي", age: 40, nationalId: "1000000102" },
    { name: "مريض ثالث تجريبي", age: 12, nationalId: "2000000103" },
  ];
  beforeAll(() => { process.env.UPLOADS_DIR = path.join(os.tmpdir(), `ruqya-test-uploads-${process.pid}`); });
  beforeEach(async () => {
    await getDb().insertInto("settings").values({ key: "bank", value: JSON.stringify({ bankName: "بنك تجريبي", accountName: "حساب تجريبي", accountNumber: "", iban: IBAN, qrDataUrl: "" }) }).execute();
  });
  async function bookGroup(patients = people) {
    const day = nextWorkday(3);
    await getDb().insertInto("open_days").values({ day }).onConflict((oc) => oc.column("day").doNothing()).execute();
    const { slots } = await getDaySlots(day);
    const start = slots.find((s) => s.state === "available")!;
    const r = await createBookingGroup({ day, slotStart: start.start, phone: "966500000222", policyVersion: DEFAULT_CONTENT.policyVersion, patients });
    const rows = await getDb().selectFrom("bookings").selectAll().orderBy("slot_start").execute();
    return { r, rows, day, slots };
  }
  const receipt = (amount: string, at = new Date(Date.now() + 60_000), iban = IBAN) =>
    makePdf(["Transfer receipt", `Beneficiary IBAN ${iban}`, `Amount ${amount} SAR`, `Date ${riyadhStamp(at)}`, `Reference 5544332211${Math.floor(Math.random() * 1e6)}`],
      { Producer: "Test Bank App", CreationDate: pdfDate(at) });

  it("مواعيد متتالية لكل مريض، برقم جوال واحد، ومجموع واحد", async () => {
    const { r, rows } = await bookGroup();
    expect(rows).toHaveLength(3);
    expect(new Set(rows.map((x) => x.group_id)).size).toBe(1);
    expect(rows.map((x) => x.customer_phone)).toEqual(["966500000222", "966500000222", "966500000222"]);
    for (let i = 1; i < 3; i++) expect(rows[i].slot_start.getTime()).toBe(rows[i - 1].slot_end.getTime());
    expect(r.references).toHaveLength(3);
    const g = await getDb().selectFrom("booking_groups").selectAll().executeTakeFirstOrThrow();
    expect(g).toMatchObject({ patient_count: 3, total_halalas: 45000, lead_reference: r.reference });
    expect(await getDb().selectFrom("patients").select("id").execute()).toHaveLength(3);
    // رسالة الدفع الموحدة: المجموع وقائمة المرضى والحساب ورابط رفع الإيصال
    const msg = await buildBookingMessage(rows[1], "payment_request");
    expect(msg.body).toContain("450");
    expect(msg.body).toContain("مريض ثالث تجريبي");
    expect(msg.body).toContain(IBAN);
    expect(msg.body).toContain(`/booking/status?ref=${encodeURIComponent(r.reference)}`);
    expect(msg.body).toContain("قبل الموعد بـ 24 ساعة");
  });

  it("يرفض هوية مكررة في الطلب، وعددًا أكبر من المسموح، ونقص المواعيد المتتالية", async () => {
    await expect(bookGroup([people[0], { ...people[1], nationalId: people[0].nationalId }])).rejects.toMatchObject({ code: "duplicate_patient" });
    const five = Array.from({ length: 5 }, (_, i) => ({ name: "مريض تجريبي رقم", age: 20, nationalId: `100000020${i}` }));
    await expect(bookGroup(five)).rejects.toMatchObject({ code: "too_many" });
    // آخر موعد في الفترة لا يتسع لمريضين
    const day = nextWorkday(4);
    await getDb().insertInto("open_days").values({ day }).onConflict((oc) => oc.column("day").doNothing()).execute();
    const { slots } = await getDaySlots(day);
    const firstPeriod = slots.filter((s) => s.periodKey === slots[0].periodKey);
    const last = firstPeriod.at(-1)!;
    await expect(createBookingGroup({ day, slotStart: last.start, phone: "966500000223", policyVersion: DEFAULT_CONTENT.policyVersion, patients: people.slice(0, 2) }))
      .rejects.toMatchObject({ code: "not_enough_slots" });
  });

  it("«تم الدفع» يؤكد كل مواعيد الطلب، و«لم يدفع» يلغيها كلها", async () => {
    const { rows } = await bookGroup();
    await markBookingPaid(rows[2].id, null, null, EX);
    const after = await getDb().selectFrom("bookings").select(["status", "payment_status"]).execute();
    expect(after.every((x) => x.status === "confirmed" && x.payment_status === "paid")).toBe(true);
    expect(await getDb().selectFrom("notifications").select("id").where("kind", "=", "confirmation").execute()).toHaveLength(3);
  });
  it("«لم يدفع» يلغي كل مواعيد الطلب ويتيحها", async () => {
    const { rows, day } = await bookGroup();
    await markBookingUnpaid(rows[0].id, null);
    expect((await getDb().selectFrom("bookings").select("status").execute()).every((x) => x.status === "cancelled")).toBe(true);
    expect((await getDaySlots(day)).slots.filter((s) => rows.some((r) => r.slot_start.toISOString() === s.start)).every((s) => s.state === "available")).toBe(true);
  });

  it("الإيصال: يُحفظ مشفّرًا ويُفحص، ولا يؤكد الحجز بنفسه؛ والملف نفسه لطلب آخر يُرفض", async () => {
    const { rows } = await bookGroup();
    const pdf = receipt("450.00");
    const r1 = await submitReceipt({ bookingId: rows[1].id, file: pdf, by: "customer" });
    expect(r1.analysis?.verdict).toBe("pass");
    expect((await getDb().selectFrom("bookings").select("status").execute()).every((x) => x.status === "pending_payment")).toBe(true);
    const saved = await getDb().selectFrom("payment_receipts").selectAll().executeTakeFirstOrThrow();
    expect(saved.booking_id).toBe(rows[0].id); // يُربط بالحجز الرئيسي للطلب
    const fs = await import("node:fs/promises");
    expect((await fs.readFile(saved.file_path)).includes(Buffer.from(IBAN))).toBe(false); // مشفّر على القرص
    expect((await readReceiptFile(saved.id))!.data.equals(pdf)).toBe(true);
    // رفع الإيصال لا يؤكد الحجز: يبقى بانتظار الدفع والمرحلة «الإيصال مرفوع — بانتظار مراجعة المنسق»
    expect((await getDb().selectFrom("bookings").select(["status", "payment_stage"]).execute()).every((x) => x.status === "pending_payment" && x.payment_stage === "receipt_submitted")).toBe(true);
    expect(saved).toMatchObject({ payer_name: "محوّل تجريبي", acknowledged: true, review_status: "pending", mime: "application/pdf" });
    expect(JSON.stringify(saved.extracted)).not.toMatch(/5544332211/); // لا تُخزَّن أرقام الإيصال نفسها
    expect((await submitReceipt({ bookingId: rows[0].id, file: pdf, by: "customer" })).duplicateUpload).toBe(true);

    // مبلغ ناقص ← غير مطابق
    expect((await submitReceipt({ bookingId: rows[0].id, file: receipt("150.00"), by: "customer" })).analysis?.verdict).toBe("fail");

    // طلب آخر يرفع الملف نفسه
    await markBookingUnpaid(rows[0].id, null);
    const day2 = nextWorkday(25);
    await getDb().insertInto("open_days").values({ day: day2 }).onConflict((oc) => oc.column("day").doNothing()).execute();
    const s2 = (await getDaySlots(day2)).slots.find((s) => s.state === "available")!;
    const g2 = await createBookingGroup({ day: day2, slotStart: s2.start, phone: "966500000224", policyVersion: DEFAULT_CONTENT.policyVersion, patients: [{ name: "مريض رابع تجريبي", age: 33, nationalId: "1000000301" }] });
    const b2 = await getDb().selectFrom("bookings").select("id").where("reference", "=", g2.reference).executeTakeFirstOrThrow();
    const r3 = await submitReceipt({ bookingId: b2.id, file: pdf, by: "customer" });
    expect(r3.analysis?.verdict).toBe("fail");
    expect(r3.analysis?.checks.find((c) => c.key === "duplicate")?.status).toBe("fail");
  });

  it("ملاحظة الحالة تُخزَّن مشفّرة", async () => {
    const { rows } = await bookGroup(people.slice(0, 1));
    const u = await getDb().insertInto("users").values({ email: `note${Date.now()}@test.local`, name: "منسق تجريبي", password_hash: "x", role: "coordinator" }).returning("id").executeTakeFirstOrThrow();
    await setCaseNote(rows[0].id, "ملاحظة تجريبية عن الحالة", u.id);
    const b = await getDb().selectFrom("bookings").select(["case_note_enc", "case_note_by"]).executeTakeFirstOrThrow();
    expect(b.case_note_enc).not.toContain("ملاحظة");
    expect(readCaseNote(b.case_note_enc)).toBe("ملاحظة تجريبية عن الحالة");
    expect(b.case_note_by).toBe(u.id);
  });
});

describe("مراحل الدفع ومراجعة الإيصال", () => {
  const IBAN2 = "SA2380000000123456789012";
  beforeAll(() => { process.env.UPLOADS_DIR = path.join(os.tmpdir(), `ruqya-test-uploads-${process.pid}`); });
  beforeEach(async () => {
    await getDb().insertInto("settings").values({ key: "bank", value: JSON.stringify({ bankName: "بنك تجريبي", accountName: "حساب تجريبي", accountNumber: "", iban: IBAN2, qrDataUrl: "" }) }).execute();
  });
  const png = () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(String(Math.random()))]);
  async function book() {
    const day = nextWorkday(5);
    await getDb().insertInto("open_days").values({ day }).onConflict((oc) => oc.column("day").doNothing()).execute();
    const slot = (await getDaySlots(day)).slots.find((s) => s.state === "available")!;
    await createBooking({ ...base, nationalId: "1888000001", day, slotStart: slot.start });
    return getDb().selectFrom("bookings").selectAll().where("national_id_hash", "is not", null).orderBy("created_at", "desc").executeTakeFirstOrThrow();
  }
  const stage = async (id: string) => (await getDb().selectFrom("bookings").select(["status", "payment_stage"]).where("id", "=", id).executeTakeFirstOrThrow());

  it("بانتظار التحويل ← بانتظار رفع الإيصال ← مرفوع ← مرفوض ← إعادة رفع ← تأكيد المنسق", async () => {
    const b = await book();
    expect(await stage(b.id)).toEqual({ status: "pending_payment", payment_stage: "awaiting_transfer" });
    await markTransferred(b.id);
    expect((await stage(b.id)).payment_stage).toBe("awaiting_receipt");
    // الحقول المطلوبة
    await expect(submitReceipt({ bookingId: b.id, file: png(), by: "customer", filename: "r.png", declaredMime: "image/png", payerName: "" })).rejects.toMatchObject({ code: "payer" });
    await expect(submitReceipt({ bookingId: b.id, file: png(), by: "customer", filename: "r.png", declaredMime: "image/png", acknowledged: false })).rejects.toBeInstanceOf(ReceiptInputError);
    await expect(submitReceipt({ bookingId: b.id, file: png(), by: "customer", filename: "r.png", declaredMime: "image/png", transferDate: "2099-01-01" })).rejects.toMatchObject({ code: "date" });
    // صورة صحيحة ← مرفوع بانتظار المراجعة، والحجز لم يتأكد
    await submitReceipt({ bookingId: b.id, file: png(), by: "customer", filename: "r.png", declaredMime: "image/png" });
    expect(await stage(b.id)).toEqual({ status: "pending_payment", payment_stage: "receipt_submitted" });
    // تأكيد دون التحقق من الاسم والتاريخ ودون سبب استثنائي ← مرفوض
    await expect(markBookingPaid(b.id, null, null)).rejects.toBeInstanceOf(ManualPaymentError);
    // رفض بسبب واضح
    await expect(rejectReceipt(b.id, null, "bogus", null)).rejects.toBeInstanceOf(ManualPaymentError);
    const rj = await rejectReceipt(b.id, null, "date_missing", null);
    expect(rj.waUrl).toContain("wa.me");
    expect(decodeURIComponent(rj.waUrl!)).toContain("تاريخ الحوالة غير ظاهر");
    expect((await stage(b.id)).payment_stage).toBe("receipt_rejected");
    // إعادة الرفع ← مرفوع مجددًا، والسابق يبقى في السجل مرفوضًا
    await submitReceipt({ bookingId: b.id, file: png(), by: "customer", filename: "r2.png", declaredMime: "image/png" });
    const rs = await getDb().selectFrom("payment_receipts").select(["review_status", "review_reason"]).orderBy("created_at").execute();
    expect(rs.map((x) => x.review_status)).toEqual(["rejected", "pending"]);
    expect(rs[0].review_reason).toContain("تاريخ الحوالة");
    // تأكيد مع التحقق ← مؤكد، والإيصال مقبول
    await markBookingPaid(b.id, null, null, { nameVisible: true, dateVisible: true });
    expect(await stage(b.id)).toEqual({ status: "confirmed", payment_stage: null });
    expect((await getDb().selectFrom("payment_receipts").select("review_status").orderBy("created_at", "desc").executeTakeFirstOrThrow()).review_status).toBe("accepted");
  });

  it("التأكيد الاستثنائي (دون تحقق) يُسجَّل في سجل التدقيق بسببه", async () => {
    const b = await book();
    await submitReceipt({ bookingId: b.id, file: png(), by: "customer", filename: "r.png", declaredMime: "image/png" });
    await markBookingPaid(b.id, null, null, { nameVisible: true, exceptionReason: "تحققت من كشف الحساب، والتاريخ مقصوص في الصورة" });
    const a = await getDb().selectFrom("audit_log").select(["action", "details"]).where("action", "=", "booking.manual_paid_exception").executeTakeFirstOrThrow();
    expect(JSON.stringify(a.details)).toContain("مقصوص");
  });

  it("يرفض أنواع الملفات غير المسموحة على الخادم", async () => {
    const b = await book();
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    await expect(submitReceipt({ bookingId: b.id, file: svg, by: "customer", filename: "r.svg", declaredMime: "image/svg+xml" })).rejects.toBeInstanceOf(ReceiptTypeError);
    await expect(submitReceipt({ bookingId: b.id, file: Buffer.from("MZ\x90\x00 fake exe"), by: "customer", filename: "r.pdf", declaredMime: "application/pdf" })).rejects.toBeInstanceOf(ReceiptTypeError);
    await expect(submitReceipt({ bookingId: b.id, file: png(), by: "customer", filename: "r.jpg", declaredMime: "image/jpeg" })).rejects.toBeInstanceOf(ReceiptTypeError);
    expect((await stage(b.id)).payment_stage).toBe("awaiting_transfer");
  });
});

import { consumeRecoveryCode, generateRecoveryCodes, storeRecoveryCodes } from "@/lib/auth/recovery";
describe("رموز استعادة التحقق الثنائي", () => {
  it("كل رمز يُستخدم مرة واحدة، ولا تُخزَّن الرموز نفسها", async () => {
    const u = await getDb().insertInto("users").values({ email: `rc${Date.now()}@test.local`, name: "منسق", password_hash: "x", role: "coordinator" }).returning("id").executeTakeFirstOrThrow();
    const codes = generateRecoveryCodes();
    await storeRecoveryCodes(u.id, codes);
    const row = await getDb().selectFrom("users").select("recovery_codes").where("id", "=", u.id).executeTakeFirstOrThrow();
    expect(JSON.stringify(row.recovery_codes)).not.toContain(codes[0]);
    expect(await consumeRecoveryCode(u.id, codes[0].toUpperCase())).toBe(true);
    expect(await consumeRecoveryCode(u.id, codes[0])).toBe(false);
    expect(await consumeRecoveryCode(u.id, "aaaaa-bbbbb")).toBe(false);
  });
});

import { bookingOpen, bookingReadiness, resetReadinessCache } from "@/lib/readiness";
describe("جاهزية استقبال الحجوزات", () => {
  const saved = { ...process.env };
  afterAll(() => { for (const k of ["ENFORCE_BOOKING_READINESS", "PUBLIC_SITE_URL", "UPLOADS_DIR"]) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } resetReadinessCache(); });
  it("يُعطَّل الحجز حين ينقص شيء أساسي، ويفتح حين تكتمل البنود", async () => {
    process.env.ENFORCE_BOOKING_READINESS = "true";
    process.env.PUBLIC_SITE_URL = "https://booking.example.org";
    process.env.UPLOADS_DIR = path.join(os.tmpdir(), `ruqya-ready-${process.pid}`);
    resetReadinessCache();
    // جدول المستخدمين لا يُفرَّغ بين التشغيلات: أزل حسابات هذا الاختبار من تشغيل سابق
    await getDb().deleteFrom("users").where("email", "like", "ready%@test.local").execute();
    let r = await bookingReadiness({ fresh: true });
    expect(r.ready).toBe(false);
    expect(r.checks.filter((c) => !c.ok).map((c) => c.key).sort()).toEqual(["bank", "coordinator", "offsite", "policies", "restore"]);
    expect(await bookingOpen()).toBe(false);
    await getDb().insertInto("users").values({ email: `ready${Date.now()}@test.local`, name: "منسق", password_hash: "x", role: "coordinator", totp_enabled: true }).execute();
    await getDb().insertInto("settings").values({ key: "bank", value: JSON.stringify({ bankName: "بنك", accountName: "حساب تجريبي", accountNumber: "", iban: "SA2380000000123456789012", qrDataUrl: "" }) }).execute();
    await getDb().insertInto("settings").values({ key: "content", value: JSON.stringify({}) }).execute();
    // نسخة خارجية قديمة (أكثر من 48 ساعة) لا تكفي، ولا يكفي النسخ دون اختبار استعادة
    await getDb().insertInto("settings").values({ key: "backup_status", value: JSON.stringify({ lastOffsiteAt: new Date(Date.now() - 50 * 3600e3).toISOString(), lastRestoreTestAt: null }) }).execute();
    r = await bookingReadiness({ fresh: true });
    expect(r.checks.filter((c) => !c.ok).map((c) => c.key).sort()).toEqual(["offsite", "restore"]);
    await getDb().updateTable("settings").set({ value: JSON.stringify({ lastOffsiteAt: new Date().toISOString(), lastOffsiteFile: "x.tar.enc", lastRestoreTestAt: new Date().toISOString(), lastRestoreTestDetail: "ok" }) }).where("key", "=", "backup_status").execute();
    r = await bookingReadiness({ fresh: true });
    expect(r.ready).toBe(true);
    resetReadinessCache();
    expect(await bookingOpen()).toBe(true);
  });
});
