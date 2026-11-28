import type { Role } from "@/lib/db/schema";

export const PERMISSIONS = {
  "dashboard.view": "عرض الصفحة الرئيسية",
  "bookings.view": "عرض الحجوزات وبيانات العملاء الضرورية",
  "bookings.manage": "تغيير حالات الحجوزات وإلغاؤها",
  "bookings.export": "تصدير الحجوزات",
  "calendar.manage": "فتح وإغلاق الأيام والفترات والمواعيد",
  "vacations.manage": "الإجازات والإعلانات",
  "requests.manage": "طلبات التأجيل والاسترداد",
  "payments.view": "عرض المدفوعات",
  "refunds.execute": "تنفيذ الاسترداد الفعلي",
  "schedule.manage": "إعدادات الجدول والسعر وساعات العمل",
  "content.edit": "تعديل مسودة المحتوى",
  "content.publish": "نشر المحتوى والسياسات",
  "messages.manage": "قوالب الرسائل وسجلها",
  "reports.view": "التقارير والمؤشرات المجمّعة",
  "assistant.use": "استخدام المساعد الذكي",
  "improvements.manage": "سجل فرص التحسين",
  "users.manage": "المستخدمون والصلاحيات",
  "security.manage": "إعدادات الأمان والتكاملات",
  "audit.view": "سجل التدقيق",
  "privacy.manage": "تصدير وحذف بيانات العملاء",
} as const;

export type Permission = keyof typeof PERMISSIONS;

export const ROLE_LABELS: Record<Role, string> = { admin: "مدير", coordinator: "منسق", viewer: "مشاهد تقارير" };

const ROLE_PERMS: Record<Role, Permission[]> = {
  admin: Object.keys(PERMISSIONS) as Permission[],
  coordinator: [
    "dashboard.view", "bookings.view", "bookings.manage", "bookings.export", "calendar.manage", "vacations.manage",
    "requests.manage", "payments.view", "content.edit", "messages.manage", "reports.view", "assistant.use", "improvements.manage",
  ],
  viewer: ["dashboard.view", "reports.view", "assistant.use"],
};

/** صلاحيات يمكن للمدير منحها إضافيًا لمستخدم غير مدير بشكل صريح. */
export const GRANTABLE: Permission[] = ["refunds.execute", "schedule.manage", "content.publish", "security.manage", "audit.view", "privacy.manage", "users.manage"];

export function permissionsFor(role: Role, extra: string[] = []): Set<Permission> {
  const s = new Set<Permission>(ROLE_PERMS[role]);
  if (role !== "admin") for (const e of extra) if ((GRANTABLE as string[]).includes(e)) s.add(e as Permission);
  return s;
}
