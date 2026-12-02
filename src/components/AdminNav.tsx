"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

export interface NavItem { href: string; label: string; group: string }

/** أيقونات بسيطة لشريط التنقل السفلي (جوال/آيباد) */
const ICONS: Record<string, React.ReactNode> = {
  "/coordinator": <path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  "/coordinator/today": <path d="M7 2v3M17 2v3M3 9h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm3 9 3 3 5-6" />,
  "/coordinator/pending": <path d="M3 7h18v10H3zM3 11h18M7 15h3" />,
  "/coordinator/bookings": <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
};
const Icon = ({ k }: { k: string }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[k]}</svg>
);
const TABS: [string, string][] = [["/coordinator", "الرئيسية"], ["/coordinator/today", "اليوم"], ["/coordinator/pending", "الدفع"], ["/coordinator/bookings", "الحجوزات"]];

/**
 * تنقل لوحة المنسق:
 * - حاسوب وآيباد أفقي: قائمة جانبية ثابتة.
 * - جوال وآيباد عمودي: شريط علوي بزر «القائمة» (درج جانبي) + شريط سفلي لأكثر الصفحات استخدامًا.
 */
export function AdminNav({ items, pendingCount = 0 }: { items: NavItem[]; pendingCount?: number }) {
  const path = usePathname();
  // القائمة مرتبطة بالصفحة التي فُتحت عليها: تُغلق تلقائيًا عند الانتقال لصفحة أخرى
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === path;
  const setOpen = (v: boolean) => setOpenAt(v ? path : null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const groups = [...new Set(items.map((i) => i.group))];
  const isActive = (href: string) => (href === "/coordinator" ? path === "/coordinator" : path === href || path.startsWith(href + "/"));
  const current = items.find((i) => isActive(i.href))?.label ?? "لوحة المنسق";
  const allowed = new Set(items.map((i) => i.href));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpenAt(null); };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    drawerRef.current?.querySelector<HTMLElement>("a, button")?.focus();
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [open]);

  const links = (
    <>
      {groups.map((g) => (
        <div key={g}>
          <div className="group">{g}</div>
          {items.filter((i) => i.group === g).map((i) => (
            <Link key={i.href} href={i.href} aria-current={isActive(i.href) ? "page" : undefined}>
              {i.label}
              {i.href === "/coordinator/pending" && pendingCount > 0 && <span className="nav-count">{pendingCount}</span>}
            </Link>
          ))}
        </div>
      ))}
    </>
  );

  return (
    <>
      <nav className="admin-side" aria-label="قائمة لوحة المنسق">
        <div style={{ fontWeight: 700, padding: "4px 12px 8px" }}>لوحة المنسق</div>
        {links}
      </nav>

      <header className="admin-bar no-print">
        <button type="button" className="admin-bar-btn" aria-expanded={open} aria-controls="admin-drawer" onClick={() => setOpen(true)}>
          <Icon k="menu" /><span>القائمة</span>
        </button>
        <div className="admin-bar-title">{current}</div>
      </header>

      {open && <div className="drawer-backdrop no-print" onClick={() => setOpen(false)} aria-hidden="true" />}
      <div id="admin-drawer" ref={drawerRef} className={`admin-drawer no-print${open ? " open" : ""}`} role="dialog" aria-modal="true" aria-label="قائمة لوحة المنسق" hidden={!open}>
        <div className="spread" style={{ padding: "4px 12px 8px" }}>
          <strong>لوحة المنسق</strong>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(false)}>إغلاق</button>
        </div>
        {links}
      </div>

      <nav className="admin-tabs no-print" aria-label="الصفحات الرئيسية">
        {TABS.filter(([href]) => allowed.has(href)).map(([href, label]) => (
          <Link key={href} href={href} aria-current={isActive(href) ? "page" : undefined}>
            <span className="tab-icon"><Icon k={href} />{href === "/coordinator/pending" && pendingCount > 0 && <span className="nav-count">{pendingCount}</span>}</span>
            <span>{label}</span>
          </Link>
        ))}
        <button type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-controls="admin-drawer">
          <span className="tab-icon"><Icon k="menu" /></span><span>المزيد</span>
        </button>
      </nav>
    </>
  );
}
