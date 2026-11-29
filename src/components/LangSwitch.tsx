"use client";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * زر تبديل لغة واجهة العميل: رابط مباشر للصفحة نفسها بـ ?lang=… (عنوان مستقل لكل لغة تفهرسه محركات البحث).
 * يحفظ proxy الاختيار في ملف تعريف لبقية التصفح.
 */
export function LangSwitch({ to, label, aria }: { to: "ar" | "en"; label: string; aria: string }) {
  const path = usePathname();
  const qs = new URLSearchParams(useSearchParams().toString());
  qs.set("lang", to);
  return (
    <a className="lang-switch" href={`${path}?${qs.toString()}`} hrefLang={to} lang={to} aria-label={aria}>{label}</a>
  );
}
