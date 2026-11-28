import Link from "next/link";
import { getSetting } from "@/lib/settings";

export const dynamic = "force-dynamic";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const content = await getSetting("content");
  const [name, sub] = content.serviceName.split("—").map((s) => s.trim());
  return (
    <>
      <a href="#main" className="skip">تخطَّ إلى المحتوى</a>
      <header className="site-header">
        <div className="container">
          <Link href="/" className="brand">{name}{sub && <small>{sub}</small>}</Link>
          <nav className="nav" aria-label="القائمة الرئيسية">
            <Link href="/book">احجز موعدًا</Link>
            <Link href="/policy">سياسة الحجز</Link>
            <Link href="/contact">تواصل معنا</Link>
          </nav>
        </div>
      </header>
      <main id="main"><div className="container">{children}</div></main>
      <footer className="site-footer">
        <div className="container">
          <nav aria-label="روابط التذييل">
            <Link href="/">الرئيسية</Link>
            <Link href="/book">حجز موعد</Link>
            <Link href="/policy">سياسة الحجز والتأجيل والاسترداد</Link>
            <Link href="/privacy">سياسة الخصوصية</Link>
            <Link href="/contact">تواصل معنا</Link>
          </nav>
          <div>جميع الأوقات بتوقيت المملكة العربية السعودية.</div>
        </div>
      </footer>
    </>
  );
}
