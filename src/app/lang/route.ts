import { NextResponse } from "next/server";
import { isLang } from "@/lib/i18n/format";
import { LANG_COOKIE } from "@/lib/i18n/locale";

/** تبديل لغة واجهة العميل: /lang?set=en&next=/book */
export function GET(req: Request) {
  const url = new URL(req.url);
  const set = url.searchParams.get("set");
  let next = url.searchParams.get("next") ?? "/";
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) next = "/";
  const res = NextResponse.redirect(new URL(next, url.origin));
  if (isLang(set)) res.cookies.set(LANG_COOKIE, set, { path: "/", maxAge: 365 * 86400, sameSite: "lax", httpOnly: false, secure: process.env.NODE_ENV === "production" });
  return res;
}
