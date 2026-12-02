import "server-only";
import { cookies, headers } from "next/headers";
import { isLang, type Lang } from "./format";

export const LANG_COOKIE = "lang";

/**
 * لغة واجهة العميل: من الرابط أولًا (?lang=en، يمررها proxy في ترويسة x-lang) ليكون لكل لغة عنوان مستقل
 * تفهرسه محركات البحث، ثم من ملف تعريف الارتباط، والعربية افتراضيًا.
 */
export async function getLang(): Promise<Lang> {
  const h = (await headers()).get("x-lang");
  if (isLang(h)) return h;
  const v = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(v) ? v : "ar";
}
export function langFromRequest(req: Request): Lang {
  const m = /(?:^|;\s*)lang=(ar|en)\b/.exec(req.headers.get("cookie") ?? "");
  return (m?.[1] as Lang) ?? "ar";
}
