/** لوحة المنسق عربية دائمًا مهما كانت لغة واجهة العميل المختارة في هذا المتصفح. */
export default function CoordinatorRoot({ children }: { children: React.ReactNode }) {
  return <div dir="rtl" lang="ar">{children}</div>;
}
