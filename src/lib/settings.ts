import "server-only";
import { db } from "@/lib/db";
import { DEFAULT_SCHEDULE } from "@/lib/schedule/defaults";
import type { ScheduleConfig } from "@/lib/schedule/types";
import { DEFAULT_CONTENT, type SiteContent } from "@/lib/content-defaults";

export interface BookingSettings {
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
}
export interface PrivacySettings {
  storeRequestAttachments: boolean;
  attachmentRetentionDays: number;
  /** 0 = معطّل. إخفاء هوية بيانات العملاء بعد عدد أيام من الموعد. */
  anonymizeAfterDays: number;
}
export interface AiSettings { enabled: boolean; monthlyBudgetUsd: number | null }
export interface MessageTemplates { confirmation: string; reminder: string; customerWhatsapp: string }

export const DEFAULT_BOOKING: BookingSettings = { priceHalalas: 15000, currency: "SAR", holdMinutes: 15, calendarDays: 42, reminderHoursBefore: 24 };
// رقم واتساب المنسق كما زوّده صاحب الخدمة (قابل للتعديل من لوحة الإدارة).
export const DEFAULT_CONTACT: ContactSettings = { coordinatorWhatsapp: "966567426426", displayPhone: "", email: "" };
export const DEFAULT_PRIVACY: PrivacySettings = { storeRequestAttachments: false, attachmentRetentionDays: 30, anonymizeAfterDays: 0 };
export const DEFAULT_AI: AiSettings = { enabled: false, monthlyBudgetUsd: null };
export const DEFAULT_TEMPLATES: MessageTemplates = {
  confirmation:
    "تم تأكيد حجزك ✅\nالخدمة: {service}\nرقم الحجز: {reference}\nالتاريخ: {date}\nالوقت: {time} (بتوقيت السعودية)\nالمبلغ المدفوع: {amount}\nللتواصل: {contact}",
  reminder: "تذكير بموعدك\nرقم الحجز: {reference}\nالتاريخ: {date}\nالوقت: {time} (بتوقيت السعودية)\nللتواصل: {contact}",
  customerWhatsapp: "السلام عليكم، لدي حجز رقم {reference} بتاريخ {date} الساعة {time}.",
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
