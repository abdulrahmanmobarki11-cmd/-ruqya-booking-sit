"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { getSetting, saveSetting, type SettingsKey } from "@/lib/settings";
import { generateDaySchedule, validateScheduleConfig } from "@/lib/schedule/generate";
import { flagConflictingBookings } from "@/lib/schedule/recheck";
import { ensureWeeklyNotices } from "@/lib/schedule/notices";
import type { Anchor, PrayerName, ScheduleConfig } from "@/lib/schedule/types";
import { formatDayShortAr, riyadhDay } from "@/lib/time";
import { isValidSaIban, normalizePhone } from "@/lib/validation";
import { isValidRule, SUPPORT_RULE_SLOTS, type SupportHoursRule } from "@/lib/support-hours";
import type { ActionResult } from "@/components/ActionForm";

const num = (fd: FormData, k: string) => Number(fd.get(k));
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

function anchor(fd: FormData, prefix: string): Anchor {
  if (str(fd, `${prefix}_type`) === "fixed") return { type: "fixed", time: str(fd, `${prefix}_time`) };
  return { type: "prayer", prayer: str(fd, `${prefix}_prayer`) as PrayerName, edge: str(fd, `${prefix}_edge`) as "adhan",
    offsetMinutes: num(fd, `${prefix}_offset`) || 0, notBefore: str(fd, `${prefix}_notBefore`) || null };
}

function parseSchedule(fd: FormData, current: ScheduleConfig): ScheduleConfig {
  const count = num(fd, "periodCount");
  const periods = [];
  for (let i = 0; i < count; i++) {
    if (fd.get(`p${i}_delete`) === "1") continue;
    const key = str(fd, `p${i}_key`);
    if (!key) continue;
    periods.push({ key, label: str(fd, `p${i}_label`) || key, capacity: num(fd, `p${i}_capacity`), start: anchor(fd, `p${i}_start`), end: anchor(fd, `p${i}_end`) });
  }
  const breaks = str(fd, "breaks").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const [range, ...label] = l.split(" ");
    const [start, end] = range.split("-");
    return { start, end, label: label.join(" ") || "استراحة" };
  });
  return {
    ...current,
    city: { name: str(fd, "cityName"), latitude: num(fd, "lat"), longitude: num(fd, "lng") },
    workWeekdays: fd.getAll("weekday").map(Number),
    windowStart: str(fd, "windowStart"), windowEnd: str(fd, "windowEnd"),
    slotMinutes: num(fd, "slotMinutes"), dailyLimit: num(fd, "dailyLimit"),
    prayerBlocks: {
      asr: { before: num(fd, "asr_before"), after: num(fd, "asr_after") },
      maghrib: { before: num(fd, "maghrib_before"), after: num(fd, "maghrib_after") },
      isha: { before: num(fd, "isha_before"), after: num(fd, "isha_after") },
    },
    ramadanIshaExtraMinutes: num(fd, "ramadanExtra"),
    ramadan: {
      enabled: fd.get("ramadanEnabled") === "1",
      label: str(fd, "ramadanLabel") || "بعد التراويح",
      startAfterIshaMinutes: num(fd, "ramadanStartAfterIsha"),
      endTime: str(fd, "ramadanEnd"),
      capacity: num(fd, "ramadanCapacity"),
      firstNight: str(fd, "ramadanFirstNight") || null,
      lastNight: str(fd, "ramadanLastNight") || null,
    },
    minLeadMinutes: num(fd, "minLead"),
    periods, breaks,
  };
}

export async function saveScheduleAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("schedule.manage");
  const current = await getSetting("schedule");
  let cfg: ScheduleConfig;
  try { cfg = parseSchedule(fd, current); } catch (e) { return { error: (e as Error).message }; }
  const errors = validateScheduleConfig(cfg);
  if (cfg.dailyLimit !== current.dailyLimit && fd.get("confirmLimit") !== "1") errors.push("لتغيير الحد اليومي يجب تأكيد ذلك صراحة بتفعيل خيار «أؤكد تغيير الحد اليومي».");
  if (errors.length) return { error: errors.join(" ") };

  // معاينة الأثر على الأيام المفتوحة القادمة
  const open = await db.selectFrom("open_days").select("day").where("day", ">=", riyadhDay()).orderBy("day").limit(30).execute();
  const shortDays = open.map((o) => ({ day: o.day, n: generateDaySchedule(o.day, cfg).slots.length })).filter((x) => x.n < cfg.dailyLimit);
  const impact = shortDays.length ? `أيام مفتوحة لا تكتمل فيها ${cfg.dailyLimit} حالة: ${shortDays.slice(0, 8).map((x) => `${formatDayShortAr(x.day)} (${x.n})`).join("، ")}.` : "كل الأيام المفتوحة القادمة تستوعب العدد الكامل.";

  if (fd.get("mode") === "preview") return { ok: `معاينة فقط (لم يُحفظ شيء): ${impact}` };

  await saveSetting("schedule", cfg, user.id, str(fd, "note") || null || undefined);
  const flagged = await flagConflictingBookings(cfg);
  await ensureWeeklyNotices({ force: true }); // يُعاد بناء ملخص الأسبوع ويُشعر المنسق إن تغيّرت الأوقات
  await audit(user, "settings.schedule", null, { flagged });
  revalidatePath("/coordinator/schedule");
  return { ok: `حُفظت الإعدادات وأُعيد حساب المواعيد غير المحجوزة. ${impact}${flagged ? ` تنبيه: ${flagged} حجز مؤكد يتعارض مع الإعداد الجديد عُلّم «يحتاج مراجعة» ولم يُغيَّر.` : ""}` };
}

export async function saveBookingSettingsAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("schedule.manage");
  const price = Number(str(fd, "price"));
  const current = await getSetting("booking");
  const next = {
    ...current,
    priceHalalas: Math.round(price * 100),
    holdMinutes: num(fd, "holdMinutes"), calendarDays: num(fd, "calendarDays"), reminderHoursBefore: num(fd, "reminderHours"),
    maxPatientsPerBooking: num(fd, "maxPatients"),
    receiptMaxMb: num(fd, "receiptMaxMb"),
    paymentMode: (fd.get("paymentMode") === "online" ? "online" : "manual_transfer") as "online" | "manual_transfer",
    manualPaymentHours: num(fd, "manualPaymentHours"),
    autoCancelUnpaid: fd.get("autoCancelUnpaid") === "1",
    minGapDays: num(fd, "minGapDays"),
    discountGapDays: num(fd, "discountGapDays"),
  };
  if (!Number.isInteger(next.minGapDays) || next.minGapDays < 1 || next.minGapDays > 365) return { error: "الفاصل بين الزيارات غير صالح" };
  if (!Number.isInteger(next.discountGapDays) || next.discountGapDays < 1 || next.discountGapDays > 365) return { error: "فاصل الخصم غير صالح" };
  if (next.manualPaymentHours < 1 || next.manualPaymentHours > 72) return { error: "مهلة السداد بالتحويل بين 1 و72 ساعة" };
  if (next.paymentMode === "online" && !process.env.PAYMENT_PROVIDER) return { error: "لا يوجد مزوّد دفع إلكتروني مهيأ" };
  if (!Number.isFinite(price) || price <= 0 || price > 10000) return { error: "سعر غير صالح" };
  if (next.holdMinutes < 5 || next.holdMinutes > 60) return { error: "مهلة الحجز المؤقت بين 5 و60 دقيقة" };
  if (next.calendarDays < 7 || next.calendarDays > 120) return { error: "عدد أيام التقويم بين 7 و120" };
  if (next.reminderHoursBefore < 1 || next.reminderHoursBefore > 72) return { error: "مدة التذكير بين 1 و72 ساعة" };
  if (!Number.isInteger(next.receiptMaxMb) || next.receiptMaxMb < 1 || next.receiptMaxMb > 20) return { error: "حجم ملف الإيصال بين 1 و20 ميجابايت" };
  if (!Number.isInteger(next.maxPatientsPerBooking) || next.maxPatientsPerBooking < 1 || next.maxPatientsPerBooking > 10) return { error: "عدد المرضى في الطلب الواحد بين 1 و10" };
  if (next.priceHalalas !== current.priceHalalas && fd.get("confirmPrice") !== "1") return { error: "لتغيير السعر يجب تأكيد ذلك صراحة." };
  await saveSetting("booking", next, user.id, str(fd, "note") || undefined);
  await audit(user, "settings.booking", null, { priceChanged: next.priceHalalas !== current.priceHalalas, price: next.priceHalalas });
  revalidatePath("/coordinator/schedule");
  return { ok: "حُفظت إعدادات الحجز. السعر الجديد يُطبَّق على الحجوزات الجديدة فقط." };
}

export async function saveContactAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("schedule.manage");
  const wa = str(fd, "coordinatorWhatsapp");
  const normalized = wa ? normalizePhone(wa) : "";
  const map = str(fd, "mapUrl");
  if (map && !/^https:\/\/[^\s]+$/.test(map)) return { error: "رابط الموقع يجب أن يبدأ بـ https://" };
  if (wa && !normalized) return { error: "رقم واتساب المنسق غير صالح" };
  const current = await getSetting("contact");
  await saveSetting("contact", {
    ...current,
    coordinatorWhatsapp: normalized ?? "", displayPhone: str(fd, "displayPhone").slice(0, 30), email: str(fd, "email").slice(0, 120),
    mapUrl: str(fd, "mapUrl").slice(0, 500),
  }, user.id);
  await audit(user, "settings.contact");
  revalidatePath("/coordinator/schedule");
  return { ok: "حُفظت بيانات التواصل." };
}

/** الحساب البنكي المعتمد وصورة باركوده (تظهر في رسالة الدفع، ويُتحقق بها من الإيصالات). */
export async function saveBankAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("schedule.manage");
  const current = await getSetting("bank");
  const iban = str(fd, "iban").replace(/\s/g, "").toUpperCase();
  const accountNumber = str(fd, "accountNumber").replace(/\D/g, "");
  if (iban && !isValidSaIban(iban)) return { error: "رقم الآيبان غير صحيح (يجب أن يكون 24 خانة يبدأ بـ SA وأن يجتاز التحقق)." };
  if (accountNumber && (accountNumber.length < 8 || accountNumber.length > 30)) return { error: "رقم الحساب غير صالح" };
  let qrDataUrl = fd.get("removeQr") === "1" ? "" : current.qrDataUrl;
  const qr = fd.get("qr");
  if (qr instanceof File && qr.size > 0) {
    if (qr.size > 400 * 1024) return { error: "صورة الباركود أكبر من 400 كيلوبايت" };
    const buf = Buffer.from(await qr.arrayBuffer());
    const mime = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? "image/png"
      : buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff ? "image/jpeg" : null;
    if (!mime) return { error: "صورة الباركود يجب أن تكون PNG أو JPEG" };
    qrDataUrl = `data:${mime};base64,${buf.toString("base64")}`;
  }
  await saveSetting("bank", {
    bankName: str(fd, "bankName").slice(0, 80), accountName: str(fd, "accountName").slice(0, 160),
    accountNumber, iban, qrDataUrl,
    instructionsAr: String(fd.get("instructionsAr") ?? "").trim().slice(0, 1000) || current.instructionsAr,
    instructionsEn: String(fd.get("instructionsEn") ?? "").trim().slice(0, 1000) || current.instructionsEn,
  }, user.id, "الحساب البنكي");
  await audit(user, "settings.bank");
  revalidatePath("/coordinator/schedule");
  return { ok: "حُفظ الحساب البنكي. يظهر الآن في رسالة الدفع وصفحة طلب العميل." };
}

/** ساعات خدمة العملاء على واتساب — منفصلة عن جدول الحجوزات ولا تغيّره. */
export async function saveSupportHoursAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("schedule.manage");
  const rules: SupportHoursRule[] = [];
  for (let i = 0; i < SUPPORT_RULE_SLOTS; i++) {
    const days = fd.getAll(`sh${i}_day`).map(Number);
    const from = str(fd, `sh${i}_from`), to = str(fd, `sh${i}_to`);
    if (!days.length && !from && !to) continue;
    const r = { days, from, to };
    if (!isValidRule(r)) return { error: `السطر ${i + 1}: اختر يومًا على الأقل، واكتب وقت بداية قبل وقت النهاية.` };
    rules.push(r);
  }
  const current = await getSetting("contact");
  await saveSetting("contact", { ...current, supportHours: rules }, user.id, "ساعات خدمة العملاء");
  await audit(user, "settings.support_hours", null, { rules });
  revalidatePath("/", "layout");
  return { ok: rules.length ? "حُفظت ساعات خدمة العملاء. جدول جلسات الرقية لم يتغير." : "حُذفت ساعات خدمة العملاء؛ لن تظهر للعميل." };
}

const RESTORABLE: SettingsKey[] = ["schedule", "booking", "contact", "templates", "privacy", "ai"];

export async function restoreVersionAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("schedule.manage");
  const id = String(fd.get("versionId"));
  const v = await db.selectFrom("settings_versions").select(["key", "value", "changed_at"]).where("id", "=", id).executeTakeFirst();
  if (!v || !RESTORABLE.includes(v.key as SettingsKey)) return { error: "نسخة غير قابلة للاستعادة هنا" };
  await saveSetting(v.key as "schedule", v.value as ScheduleConfig, user.id, `استعادة نسخة ${v.changed_at.toISOString()}`);
  let flagged = 0;
  if (v.key === "schedule") flagged = await flagConflictingBookings(v.value as ScheduleConfig);
  await audit(user, "settings.restore", v.key, { versionId: id, flagged });
  revalidatePath("/coordinator/schedule");
  return { ok: `استُعيدت النسخة.${flagged ? ` ${flagged} حجز يحتاج مراجعة.` : ""}` };
}
