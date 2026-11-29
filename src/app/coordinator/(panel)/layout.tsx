import type { Metadata } from "next";
import Link from "next/link";
import { AdminNav, type NavItem } from "@/components/AdminNav";
import { requireUser } from "@/lib/auth/session";
import type { Permission } from "@/lib/auth/permissions";
import { integrationStatus } from "@/lib/env";
import { getSetting } from "@/lib/settings";
import { db } from "@/lib/db";
import { logoutAction } from "../login/actions";

export const metadata: Metadata = { title: "لوحة المنسق", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const NAV: (NavItem & { perm: Permission })[] = [
  { href: "/coordinator", label: "الرئيسية", group: "عام", perm: "dashboard.view" },
  { href: "/coordinator/today", label: "مواعيد اليوم والحضور", group: "التشغيل", perm: "bookings.view" },
  { href: "/coordinator/pending", label: "المدفوعات والإيصالات", group: "التشغيل", perm: "payments.view" },
  { href: "/coordinator/bookings", label: "الحجوزات", group: "التشغيل", perm: "bookings.view" },
  { href: "/coordinator/cancelled", label: "الحجوزات الملغاة", group: "التشغيل", perm: "bookings.view" },
  { href: "/coordinator/patients", label: "المرضى", group: "التشغيل", perm: "bookings.view" },
  { href: "/coordinator/requests", label: "طلبات التأجيل والاسترداد", group: "التشغيل", perm: "requests.manage" },
  { href: "/coordinator/payments", label: "المدفوعات", group: "التشغيل", perm: "payments.view" },
  { href: "/coordinator/messages", label: "الرسائل والقوالب", group: "التشغيل", perm: "messages.manage" },
  { href: "/coordinator/calendar", label: "التقويم وفتح الأيام", group: "الجدول", perm: "calendar.manage" },
  { href: "/coordinator/vacations", label: "الإجازات والإعلانات", group: "الجدول", perm: "vacations.manage" },
  { href: "/coordinator/schedule-updates", label: "تحديثات المواقيت", group: "الجدول", perm: "calendar.manage" },
  { href: "/coordinator/schedule", label: "إعدادات الجدول والسعر", group: "الجدول", perm: "schedule.manage" },
  { href: "/coordinator/content", label: "محتوى الموقع", group: "الموقع", perm: "content.edit" },
  { href: "/coordinator/reports", label: "التقارير", group: "التحليل", perm: "reports.view" },
  { href: "/coordinator/assistant", label: "المساعد الذكي", group: "التحليل", perm: "assistant.use" },
  { href: "/coordinator/improvements", label: "فرص التحسين", group: "التحليل", perm: "improvements.manage" },
  { href: "/coordinator/users", label: "حسابات المنسقين", group: "النظام", perm: "users.manage" },
  { href: "/coordinator/audit", label: "سجل التدقيق", group: "النظام", perm: "audit.view" },
  { href: "/coordinator/security", label: "الأمان والتكاملات", group: "النظام", perm: "dashboard.view" },
];

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  // التخطيط يعرض التنقل فقط؛ كل صفحة تتحقق بنفسها (ومنها إلزام التحقق الثنائي)
  const user = await requireUser(undefined, { allowMfaSetup: true });
  const items = NAV.filter((n) => user.permissions.has(n.perm)).map(({ href, label, group }) => ({ href, label, group }));
  const pay = integrationStatus().payment;
  const online = (await getSetting("booking")).paymentMode === "online";
  // عدد طلبات الحجز بانتظار الدفع (طلب لعدة مرضى = واحد) — يظهر على زر «الدفع»
  const pendingCount = user.permissions.has("payments.view")
    ? Number((await db.selectFrom("bookings").select((eb) => eb.fn.count<string>(eb.fn.coalesce("group_id", "id")).distinct().as("n"))
        .where("status", "=", "pending_payment").executeTakeFirstOrThrow()).n)
    : 0;
  return (
    <div className="admin-shell">
      <AdminNav items={items} pendingCount={pendingCount} />
      <div className="admin-main">
        <div className="admin-top no-print">
          <div className="small muted">{user.name} — منسق{!user.totpEnabled && <> · <Link href="/coordinator/security">فعّل التحقق الثنائي</Link></>}</div>
          <div className="row">
            {online && pay.isTestMode && <span className="badge badge-warning">الدفع في وضع تجريبي</span>}
            <Link href="/" className="btn btn-secondary btn-sm" target="_blank">عرض الموقع</Link>
            <form action={logoutAction}><button className="btn btn-secondary btn-sm">خروج</button></form>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
