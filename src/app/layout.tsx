import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "الرقية الشرعية — الشيخ علاء المباركي", template: "%s | الرقية الشرعية — الشيخ علاء المباركي" },
  description: "حجز موعد جلسة الرقية الشرعية الفردية مع الشيخ علاء المباركي والدفع إلكترونيًا.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#1f5a46" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
