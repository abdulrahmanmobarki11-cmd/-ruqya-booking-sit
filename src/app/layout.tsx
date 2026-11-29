import type { Metadata, Viewport } from "next";
import { getLang } from "@/lib/i18n/locale";
import { StackTables } from "@/components/StackTables";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const en = (await getLang()) === "en";
  const name = en ? "Ruqyah — Sheikh Alaa Al-Mubaraki" : "الرقية الشرعية — الشيخ علاء المباركي";
  return {
    title: { default: name, template: `%s | ${name}` },
    description: en ? "Book an individual Ruqyah session with Sheikh Alaa Al-Mubaraki." : "حجز موعد جلسة الرقية الشرعية الفردية مع الشيخ علاء المباركي.",
    // أثناء التجربة: إخفاء الموقع عن محركات البحث
    ...(process.env.SITE_NOINDEX === "true" ? { robots: { index: false, follow: false } } : {}),
  };
}
// viewportFit: cover ← احترام حواف آيفون (الشريط السفلي في لوحة المنسق)
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#1f5a46", viewportFit: "cover" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} dir={lang === "en" ? "ltr" : "rtl"}>
      <body>{children}<StackTables /></body>
    </html>
  );
}
