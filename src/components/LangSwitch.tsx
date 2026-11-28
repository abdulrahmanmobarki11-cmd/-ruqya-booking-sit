"use client";
import { usePathname, useSearchParams } from "next/navigation";

/** زر تبديل لغة واجهة العميل؛ يحافظ على الصفحة الحالية. */
export function LangSwitch({ to, label, aria }: { to: "ar" | "en"; label: string; aria: string }) {
  const path = usePathname();
  const qs = useSearchParams().toString();
  const next = path + (qs ? `?${qs}` : "");
  return (
    <a className="lang-switch" href={`/lang?set=${to}&next=${encodeURIComponent(next)}`} hrefLang={to} lang={to} aria-label={aria}>{label}</a>
  );
}
