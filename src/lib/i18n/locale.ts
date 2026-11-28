import "server-only";
import { cookies } from "next/headers";
import { isLang, type Lang } from "./format";

export const LANG_COOKIE = "lang";

/** لغة واجهة العميل من ملف تعريف الارتباط (العربية افتراضيًا). */
export async function getLang(): Promise<Lang> {
  const v = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(v) ? v : "ar";
}
export function langFromRequest(req: Request): Lang {
  const m = /(?:^|;\s*)lang=(ar|en)\b/.exec(req.headers.get("cookie") ?? "");
  return (m?.[1] as Lang) ?? "ar";
}
