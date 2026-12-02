import type { Metadata } from "next";

/** كل صفحات المنسق (ومنها تسجيل الدخول) خارج محركات البحث. */
export const metadata: Metadata = { robots: { index: false, follow: false, nocache: true } };

/** لوحة المنسق عربية دائمًا مهما كانت لغة واجهة العميل المختارة في هذا المتصفح. */
export default function CoordinatorRoot({ children }: { children: React.ReactNode }) {
  return <div dir="rtl" lang="ar">{children}</div>;
}
