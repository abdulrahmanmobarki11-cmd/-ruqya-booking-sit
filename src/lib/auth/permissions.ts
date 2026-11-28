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

export const ROLE_LABELS: Record<Role, string> = { coordinator: "منسق" };

/**
 * دور واحد فقط (المنسق) بكل الصلاحيات، حسب قرار صاحب الخدمة.
 * أُبقيت قائمة الصلاحيات وفحوصها في كل صفحة وإجراء، لتسهيل إضافة أدوار محدودة لاحقًا إن لزم.
 */
export function permissionsFor(role: Role): Set<Permission> {
  void role;
  return new Set(Object.keys(PERMISSIONS) as Permission[]);
}
