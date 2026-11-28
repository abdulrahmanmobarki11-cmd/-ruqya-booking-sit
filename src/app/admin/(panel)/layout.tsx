import type { Metadata } from "next";
import Link from "next/link";
import { AdminNav, type NavItem } from "@/components/AdminNav";
import { requireUser } from "@/lib/auth/session";
import { ROLE_LABELS, type Permission } from "@/lib/auth/permissions";
import { integrationStatus } from "@/lib/env";
import { logoutAction } from "../login/actions";

export const metadata: Metadata = { title: "لوحة الإدارة", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const NAV: (NavItem & { perm: Permission })[] = [
  { href: "/admin", label: "الرئيسية", group: "عام", perm: "dashboard.view" },
  { href: "/admin/bookings", label: "الحجوزات", group: "التشغيل", perm: "bookings.view" },
  { href: "/admin/requests", label: "طلبات التأجيل والاسترداد", group: "التشغيل", perm: "requests.manage" },
  { href: "/admin/payments", label: "المدفوعات", group: "التشغيل", perm: "payments.view" },
  { href: "/admin/messages", label: "الرسائل والقوالب", group: "التشغيل", perm: "messages.manage" },
  { href: "/admin/calendar", label: "التقويم وفتح الأيام", group: "الجدول", perm: "calendar.manage" },
  { href: "/admin/vacations", label: "الإجازات والإعلانات", group: "الجدول", perm: "vacations.manage" },
  { href: "/admin/schedule", label: "إعدادات الجدول والسعر", group: "الجدول", perm: "schedule.manage" },
  { href: "/admin/content", label: "محتوى الموقع", group: "الموقع", perm: "content.edit" },
  { href: "/admin/reports", label: "التقارير", group: "التحليل", perm: "reports.view" },
  { href: "/admin/assistant", label: "المساعد الذكي", group: "التحليل", perm: "assistant.use" },
  { href: "/admin/improvements", label: "فرص التحسين", group: "التحليل", perm: "improvements.manage" },
  { href: "/admin/users", label: "المستخدمون والصلاحيات", group: "النظام", perm: "users.manage" },
  { href: "/admin/audit", label: "سجل التدقيق", group: "النظام", perm: "audit.view" },
  { href: "/admin/security", label: "الأمان والتكاملات", group: "النظام", perm: "dashboard.view" },
];

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const items = NAV.filter((n) => user.permissions.has(n.perm)).map(({ href, label, group }) => ({ href, label, group }));
  const pay = integrationStatus().payment;
  return (
    <div className="admin-shell">
      <AdminNav items={items} />
      <div className="admin-main">
        <div className="admin-top no-print">
          <div className="small muted">{user.name} — {ROLE_LABELS[user.role]}{!user.totpEnabled && <> · <Link href="/admin/security">فعّل التحقق الثنائي</Link></>}</div>
          <div className="row">
            {pay.isTestMode && <span className="badge badge-warning">الدفع في وضع تجريبي</span>}
            <Link href="/" className="btn btn-secondary btn-sm" target="_blank">عرض الموقع</Link>
            <form action={logoutAction}><button className="btn btn-secondary btn-sm">خروج</button></form>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
