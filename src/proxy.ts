import { NextResponse, type NextRequest } from "next/server";
import { routeForHost } from "@/lib/site";

/**
 * طبقة أولى قبل الوصول للصفحات (الحماية الفعلية تبقى على الخادم في كل صفحة وإجراء وطلب API):
 * - فصل النطاقين: لوحة المنسق لا تُفتح على نطاق العميل، ونطاق المنسق لا يعرض صفحات العميل.
 * - سياسة أمان المحتوى (CSP) برمز nonce جديد لكل طلب.
 * - لغة الصفحة من الرابط (?lang=en) لتكون لكل لغة عنوان مستقل تفهرسه محركات البحث، وتُحفظ في ملف تعريف.
 * - منع فهرسة لوحة المنسق وصفحات الحجز الخاصة (X-Robots-Tag).
 * - قائمة IP اختيارية للوحة، وإعادة التوجيه لتسجيل الدخول عند غياب الجلسة.
 */
const LANG_COOKIE = "lang";

function csp(nonce: string) {
  const dev = process.env.NODE_ENV !== "production";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // سمات style داخلية تستخدمها الواجهة؛ السكربتات هي المقيدة بالـ nonce
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "frame-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

export function proxy(req: NextRequest) {
  const { pathname, search, searchParams } = req.nextUrl;
  const route = routeForHost(req.headers.get("host"), pathname, search);
  if (route.action === "notFound") return new NextResponse("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex, nofollow" } });
  if (route.action === "redirect") return NextResponse.redirect(route.to, 308);

  const isCoord = pathname === "/coordinator" || pathname.startsWith("/coordinator/") || pathname.startsWith("/api/admin");
  if (isCoord) {
    const allow = (process.env.ADMIN_IP_ALLOWLIST ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    if (allow.length) {
      const hops = Number(process.env.TRUSTED_PROXY_HOPS ?? 1);
      const xff = (req.headers.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      const ip = hops > 0 && xff.length ? xff[Math.max(0, xff.length - hops)] : req.headers.get("x-real-ip") ?? "";
      if (!allow.includes(ip)) return new NextResponse("Not found", { status: 404 });
    }
    const isLogin = pathname.startsWith("/coordinator/login");
    const hasCookie = req.cookies.has("__Host-ruqya_admin") || req.cookies.has("ruqya_admin");
    if (!isLogin && !hasCookie && !pathname.startsWith("/api/")) {
      return NextResponse.redirect(new URL("/coordinator/login", req.url));
    }
  }

  const requestHeaders = new Headers(req.headers);
  const isApi = pathname.startsWith("/api/");
  const nonce = isApi ? "" : Buffer.from(crypto.randomUUID()).toString("base64");
  if (!isApi) {
    requestHeaders.set("x-nonce", nonce);
    requestHeaders.set("Content-Security-Policy", csp(nonce));
  }
  const lang = searchParams.get("lang");
  const validLang = lang === "ar" || lang === "en" ? lang : null;
  if (validLang) requestHeaders.set("x-lang", validLang);

  const res = NextResponse.next({ request: { headers: requestHeaders } });
  if (!isApi) res.headers.set("Content-Security-Policy", csp(nonce));
  if (route.noindex) res.headers.set("X-Robots-Tag", "noindex, nofollow");
  if (validLang && req.cookies.get(LANG_COOKIE)?.value !== validLang) {
    res.cookies.set(LANG_COOKIE, validLang, { path: "/", maxAge: 365 * 86400, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  }
  return res;
}

export const config = {
  // يشمل طلبات الجلب المسبق أيضًا: لا استثناء يمكن تفعيله بترويسة يرسلها المتصفح
  matcher: ["/((?!_next/static|_next/image|favicon.ico|og.png).*)"],
};
