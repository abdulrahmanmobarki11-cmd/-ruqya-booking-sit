import Link from "next/link";
import { Suspense } from "react";
import { LangSwitch } from "@/components/LangSwitch";
import { contentFor } from "@/lib/i18n/content";
import { t } from "@/lib/i18n/dict";
import { getLang } from "@/lib/i18n/locale";
import { getSetting } from "@/lib/settings";

export const dynamic = "force-dynamic";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  const d = t(lang);
  const content = contentFor(await getSetting("content"), lang);
  const [name, sub] = content.serviceName.split("—").map((s) => s.trim());
  return (
    <>
      <a href="#main" className="skip">{d.skip}</a>
      <header className="site-header">
        <div className="container">
          <Link href="/" className="brand">{name}{sub && <small>{sub}</small>}</Link>
          <div className="header-tools">
            <nav className="nav" aria-label={d.navMain}>
              <Link href="/book">{d.navBook}</Link>
              <Link href="/service">{d.navService}</Link>
              <Link href="/policy">{d.navPolicy}</Link>
              <Link href="/contact">{d.navContact}</Link>
            </nav>
            <Suspense fallback={null}><LangSwitch to={lang === "en" ? "ar" : "en"} label={d.switchTo} aria={d.switchLabel} /></Suspense>
          </div>
        </div>
      </header>
      <main id="main"><div className="container">{children}</div></main>
      <footer className="site-footer">
        <div className="container">
          <nav aria-label={d.navMain}>
            <Link href="/">{d.footHome}</Link>
            <Link href="/book">{d.footBook}</Link>
            <Link href="/service">{d.footService}</Link>
            <Link href="/policy">{d.footPolicy}</Link>
            <Link href="/privacy">{d.footPrivacy}</Link>
            <Link href="/contact">{d.footContact}</Link>
          </nav>
          <div><Link href="/contact">{d.footWaOnly}</Link></div>
          <div>{d.footNote}</div>
        </div>
      </footer>
    </>
  );
}
