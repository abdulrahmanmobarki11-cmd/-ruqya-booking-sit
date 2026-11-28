import { NextResponse, type NextRequest } from "next/server";

/**
 * حماية أولية للوحة المنسق (قبل الوصول للخادم):
 * - قائمة IP مسموحة اختيارية (ADMIN_IP_ALLOWLIST).
 * - إعادة التوجيه لصفحة الدخول عند غياب ملف تعريف الجلسة.
 * التحقق الفعلي من الجلسة والصلاحيات يتم في الخادم داخل كل صفحة وإجراء.
 */
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const allow = (process.env.ADMIN_IP_ALLOWLIST ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (allow.length) {
    const hops = Number(process.env.TRUSTED_PROXY_HOPS ?? 1);
    const xff = (req.headers.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const ip = hops > 0 && xff.length ? xff[Math.max(0, xff.length - hops)] : req.headers.get("x-real-ip") ?? "";
    if (!allow.includes(ip)) return new NextResponse("Not found", { status: 404 });
  }
  const isLogin = pathname.startsWith("/coordinator/login");
  const hasCookie = req.cookies.has("__Host-ruqya_admin") || req.cookies.has("ruqya_admin");
  if (!isLogin && !hasCookie) return NextResponse.redirect(new URL("/coordinator/login", req.url));
  return NextResponse.next();
}

export const config = { matcher: ["/coordinator/:path*", "/api/admin/:path*"] };
