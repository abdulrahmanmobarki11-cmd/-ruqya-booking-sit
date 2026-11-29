import type { Metadata, Viewport } from "next";
import { getLang } from "@/lib/i18n/locale";
import { noindexAll, SITE_NAME } from "@/lib/seo";
import { siteConfig } from "@/lib/site";
import { StackTables } from "@/components/StackTables";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  const name = SITE_NAME[lang];
  const google = process.env.GOOGLE_SITE_VERIFICATION?.trim();
  const bing = process.env.BING_SITE_VERIFICATION?.trim();
  return {
    metadataBase: new URL(siteConfig().pub),
    applicationName: name,
    title: { default: name, template: `%s | ${name}` },
    description: lang === "en" ? "Book an individual Ruqyah session with Sheikh Alaa Al-Mubaraki." : "حجز موعد جلسة الرقية الشرعية الفردية مع الشيخ علاء المباركي.",
    // رموز التحقق من ملكية الموقع (Google Search Console وBing Webmaster Tools) من متغيرات البيئة
    verification: { ...(google ? { google } : {}), ...(bing ? { other: { "msvalidate.01": bing } } : {}) },
    // أثناء التجربة (SITE_NOINDEX=true): إخفاء الموقع كله عن محركات البحث
    ...(noindexAll() ? { robots: { index: false, follow: false } } : {}),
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
