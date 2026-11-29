/**
 * رابطا المنصة: واجهة العميل (PUBLIC_SITE_URL) وواجهة المنسق (COORDINATOR_SITE_URL).
 * يمكن أن يكونا نطاقين فرعيين للتطبيق نفسه. فصل الرابط ليس حماية بحد ذاته:
 * الحماية الفعلية هي تسجيل الدخول والتفويض على الخادم في كل صفحة وطلب.
 * دوال نقية (بلا server-only) لتعمل في proxy وفي الاختبارات.
 */
type Env = Record<string, string | undefined>;
const trim = (u: string) => u.replace(/\/+$/, "");
const hostOf = (u: string) => { try { return new URL(u).host.toLowerCase(); } catch { return ""; } };

export function siteConfig(env: Env = process.env) {
  const pub = trim(env.PUBLIC_SITE_URL || env.APP_URL || "http://localhost:3000");
  const coord = trim(env.COORDINATOR_SITE_URL || pub);
  const pubHost = hostOf(pub), coordHost = hostOf(coord);
  return { pub, coord, pubHost, coordHost, split: Boolean(coordHost) && coordHost !== pubHost };
}

/** مسارات واجهة المنسق (صفحات وواجهات برمجية). */
export const isCoordinatorPath = (p: string) => p === "/coordinator" || p.startsWith("/coordinator/") || p.startsWith("/api/admin/") || p === "/api/admin";
/** ما يُسمح بطلبه على نطاق المنسق غير صفحاته. */
const COORD_HOST_EXTRAS = ["/api/health", "/robots.txt", "/favicon.ico", "/icon.svg", "/_next/"];
/** صفحات خاصة بالعميل لا تُفهرس أبدًا (روابط حجزه السرية، الدفع، تبديل اللغة، الواجهات البرمجية). */
export const isPrivatePublicPath = (p: string) => /^\/(booking|pay|payment|lang|api)(\/|$)/.test(p);

export type HostRoute =
  | { action: "next"; noindex: boolean }
  | { action: "notFound" }
  | { action: "redirect"; to: string };

/** قرار التوجيه حسب النطاق المطلوب. */
export function routeForHost(hostHeader: string | null, pathname: string, search: string, cfg = siteConfig()): HostRoute {
  const host = (hostHeader ?? "").toLowerCase();
  if (!cfg.split) return { action: "next", noindex: isCoordinatorPath(pathname) || isPrivatePublicPath(pathname) };
  if (host === cfg.coordHost) {
    if (pathname === "/") return { action: "redirect", to: `${cfg.coord}/coordinator` };
    if (isCoordinatorPath(pathname) || COORD_HOST_EXTRAS.some((x) => pathname === x || (x.endsWith("/") && pathname.startsWith(x)))) {
      return { action: "next", noindex: true };
    }
    return { action: "redirect", to: `${cfg.pub}${pathname}${search}` };
  }
  // نطاق العميل (أو أي اسم داخلي مثل خدمة المهام الدورية): لا تُفتح لوحة المنسق هنا إطلاقًا
  if (isCoordinatorPath(pathname)) return { action: "notFound" };
  return { action: "next", noindex: isPrivatePublicPath(pathname) };
}
