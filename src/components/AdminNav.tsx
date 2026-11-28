"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

export interface NavItem { href: string; label: string; group: string }

export function AdminNav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  const router = useRouter();
  const groups = [...new Set(items.map((i) => i.group))];
  const isActive = (href: string) => (href === "/coordinator" ? path === "/coordinator" : path === href || path.startsWith(href + "/"));
  return (
    <>
      <nav className="admin-side" aria-label="قائمة لوحة المنسق">
        <div style={{ fontWeight: 700, padding: "4px 12px 8px" }}>لوحة المنسق</div>
        {groups.map((g) => (
          <div key={g}>
            <div className="group">{g}</div>
            {items.filter((i) => i.group === g).map((i) => (
              <Link key={i.href} href={i.href} aria-current={isActive(i.href) ? "page" : undefined}>{i.label}</Link>
            ))}
          </div>
        ))}
      </nav>
      <div className="mobile-nav">
        <label htmlFor="admin-jump" className="small">انتقل إلى</label>
        <select id="admin-jump" value={items.find((i) => isActive(i.href))?.href ?? "/coordinator"} onChange={(e) => router.push(e.target.value)}>
          {items.map((i) => <option key={i.href} value={i.href}>{i.label}</option>)}
        </select>
      </div>
    </>
  );
}
