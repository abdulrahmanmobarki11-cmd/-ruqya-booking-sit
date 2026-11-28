import "server-only";
import { db } from "@/lib/db";
import { DEFAULT_SCHEDULE } from "@/lib/schedule/defaults";
import type { ScheduleConfig } from "@/lib/schedule/types";
import { DEFAULT_CONTENT, type SiteContent } from "@/lib/content-defaults";
import { DEFAULT_SUPPORT_HOURS, type SupportHoursRule } from "@/lib/support-hours";

export interface BookingSettings {
  /**
   * manual_transfer: يُسجَّل الحجز «بانتظار الدفع»، ويتواصل المنسق مع العميل للتحويل البنكي خلال مهلة،
   * ثم يؤكد أو يلغي بنفسه. online: الدفع عبر بوابة إلكترونية (يُفعَّل بعد ربط البوابة).
   */
  paymentMode: "manual_transfer" | "online";
  /** مهلة السداد بالتحويل البنكي (ساعات) */
  manualPaymentHours: number;
  /** إلغاء آلي للحجوزات غير المسددة بعد المهلة (معطّل افتراضيًا: المنسق يقرر بنفسه) */
  autoCancelUnpaid: boolean;
  /** أقل فاصل بين زيارات المريض الواحد (أيام) */
  minGapDays: number;
  /** الفاصل لمن له خصم (أيام) */
  discountGapDays: number;
  priceHalalas: number;
  currency: "SAR";
  holdMinutes: number;
  /** عدد الأيام القادمة المعروضة في تقويم العميل */
  calendarDays: number;
  reminderHoursBefore: number;
}
export interface ContactSettings {
  coordinatorWhatsapp: string; // صيغة دولية بدون + (مثل 9665XXXXXXXX)
  displayPhone: string;
  email: string;
  /** بيانات التحويل البنكي (اسم المستفيد، البنك، الآيبان) — تظهر في رسالة طلب الدفع */
  bankDetails: string;
  /** رابط موقع الرقية على الخريطة — يظهر للعميل وفي رسائل التأكيد والتذكير */
  mapUrl: string;
  /** ساعات خدمة العملاء على واتساب (للرد على الاستفسارات فقط — لا علاقة لها بجدول جلسات الرقية) */
  supportHours: SupportHoursRule[];
}
export interface PrivacySettings {
  storeRequestAttachments: boolean;
  attachmentRetentionDays: number;
  /** 0 = معطّل. إخفاء هوية بيانات العملاء بعد عدد أيام من الموعد. */
  anonymizeAfterDays: number;
}
export interface AiSettings { enabled: boolean; monthlyBudgetUsd: number | null }
export interface MessageTemplates {
  confirmation: string; reminder: string; customerWhatsapp: string; paymentRequest: string; cancelledUnpaid: string;
  /** النسخ الإنجليزية — تُرسل لمن حجز بالإنجليزية */
  confirmationEn: string; reminderEn: string; paymentRequestEn: string; cancelledUnpaidEn: string;
}

export const DEFAULT_BOOKING: BookingSettings = { paymentMode: "manual_transfer", manualPaymentHours: 6, autoCancelUnpaid: false, minGapDays: 13, discountGapDays: 30, priceHalalas: 15000, currency: "SAR", holdMinutes: 15, calendarDays: 42, reminderHoursBefore: 24 };
// رقم واتساب المنسق كما زوّده صاحب الخدمة (قابل للتعديل من لوحة المنسق).
export const DEFAULT_CONTACT: ContactSettings = { coordinatorWhatsapp: "966567426426", displayPhone: "", email: "", bankDetails: "",
  // موقع الرقية كما زوّده صاحب الخدمة
  mapUrl: "https://maps.app.goo.gl/wYWD5FYLKw3CpoxD6",
  // ساعات الرد على واتساب كما حددها صاحب الخدمة: الأحد–الأربعاء 5–11 م، السبت 5–10 م
  supportHours: DEFAULT_SUPPORT_HOURS };
export const DEFAULT_PRIVACY: PrivacySettings = { storeRequestAttachments: false, attachmentRetentionDays: 30, anonymizeAfterDays: 0 };
export const DEFAULT_AI: AiSettings = { enabled: false, monthlyBudgetUsd: null };
export const DEFAULT_TEMPLATES: MessageTemplates = {
  confirmation:
    "تم تأكيد حجزك ✅\nالخدمة: {service}\nرقم الحجز: {reference}\nالمريض: {name}\nالتاريخ: {date}\nالوقت: {time} (بتوقيت السعودية)\nالمبلغ المدفوع: {amount}\nالموقع: {location}\n\n{attendance}\n\nللتواصل: {contact}",
  reminder: "تذكير بموعدك\nرقم الحجز: {reference}\nالتاريخ: {date}\nالوقت: {time} (بتوقيت السعودية)\nالموقع: {location}\nللتواصل: {contact}",
  customerWhatsapp: "السلام عليكم، لدي حجز رقم {reference} بتاريخ {date} الساعة {time}.",
  paymentRequest:
    "السلام عليكم {name}،\nاستلمنا طلب حجزك رقم {reference}\nالتاريخ: {date}\nالوقت: {time} (بتوقيت السعودية)\nالمبلغ: {amount}\n\nلتأكيد الموعد يُرجى التحويل البنكي وإرسال صورة الإيصال هنا قبل: {deadline}\n{bank}\n\nفي حال عدم السداد خلال المهلة يُلغى الموعد.",
  confirmationEn:
    "Your booking is confirmed ✅\nService: {service}\nBooking number: {reference}\nPatient: {name}\nDate: {date}\nTime: {time} (Saudi Arabia time)\nAmount paid: {amount}\nLocation: {location}\n\n{attendance}\n\nContact: {contact}",
  reminderEn: "Appointment reminder\nBooking number: {reference}\nDate: {date}\nTime: {time} (Saudi Arabia time)\nLocation: {location}\nContact: {contact}",
  paymentRequestEn:
    "Hello {name},\nWe received your booking request {reference}\nDate: {date}\nTime: {time} (Saudi Arabia time)\nAmount: {amount}\n\nTo confirm your appointment, please make a bank transfer and send a photo of the receipt here before: {deadline}\n{bank}\n\nIf payment is not made in time, the appointment will be cancelled.",
  cancelledUnpaidEn:
    "Hello {name},\nWe're sorry, your appointment {reference} ({date} - {time}) was cancelled because payment was not made in time.\nYou can book again from the available times: {link}",
  cancelledUnpaid:
    "السلام عليكم {name}،\nنعتذر، أُلغي موعدك رقم {reference} ({date} - {time}) لعدم السداد في الوقت المحدد.\nيمكنك الحجز مرة أخرى حسب المواعيد المتوفرة: {link}",
};

export interface SettingsMap {
  schedule: ScheduleConfig;
  booking: BookingSettings;
  contact: ContactSettings;
  privacy: PrivacySettings;
  ai: AiSettings;
  templates: MessageTemplates;
  content: SiteContent;
  content_draft: SiteContent;
}
export type SettingsKey = keyof SettingsMap;

const DEFAULTS: SettingsMap = {
  schedule: DEFAULT_SCHEDULE,
  booking: DEFAULT_BOOKING,
  contact: DEFAULT_CONTACT,
  privacy: DEFAULT_PRIVACY,
  ai: DEFAULT_AI,
  templates: DEFAULT_TEMPLATES,
  content: DEFAULT_CONTENT,
  content_draft: DEFAULT_CONTENT,
};

export async function getSetting<K extends SettingsKey>(key: K): Promise<SettingsMap[K]> {
  const row = await db.selectFrom("settings").select("value").where("key", "=", key).executeTakeFirst();
  const def = DEFAULTS[key];
  if (!row) return structuredClone(def);
  return { ...structuredClone(def), ...(row.value as object) } as SettingsMap[K];
}

/** يحفظ الإعداد ويحتفظ بنسخة في السجل (للرجوع ولمعرفة من عدّل). */
export async function saveSetting<K extends SettingsKey>(key: K, value: SettingsMap[K], userId: string | null, note?: string) {
  const json = JSON.stringify(value);
  await db.transaction().execute(async (trx) => {
    await trx.insertInto("settings")
      .values({ key, value: json, updated_by: userId })
      .onConflict((oc) => oc.column("key").doUpdateSet({ value: json, updated_by: userId, updated_at: new Date() }))
      .execute();
    await trx.insertInto("settings_versions").values({ key, value: json, changed_by: userId, note: note ?? null }).execute();
  });
}

export async function listSettingVersions(key: SettingsKey, limit = 20) {
  return db.selectFrom("settings_versions")
    .leftJoin("users", "users.id", "settings_versions.changed_by")
    .select(["settings_versions.id", "settings_versions.value", "settings_versions.note", "settings_versions.changed_at", "users.name as changed_by_name"])
    .where("settings_versions.key", "=", key)
    .orderBy("settings_versions.changed_at", "desc")
    .limit(limit)
    .execute();
}
