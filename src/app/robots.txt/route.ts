import { siteConfig } from "@/lib/site";
import { noindexAll } from "@/lib/seo";

export const dynamic = "force-dynamic";

/**
 * robots.txt حسب النطاق. نطاق المنسق: منع كامل. نطاق العميل: السماح بالصفحات العامة ومنع روابط الحجز الخاصة.
 * لا يُذكر فيه مسار لوحة المنسق (لا نعلن عنها)، ولا يُعد وسيلة حماية: الحماية بتسجيل الدخول على الخادم.
 */
export function GET(req: Request) {
  const cfg = siteConfig();
  const host = (req.headers.get("host") ?? "").toLowerCase();
  const block = noindexAll() || (cfg.split && host === cfg.coordHost);
  const body = block
    ? "User-agent: *\nDisallow: /\n"
    : ["User-agent: *", "Allow: /", "Disallow: /api/", "Disallow: /booking/", "Disallow: /pay/", "Disallow: /payment/", "Disallow: /lang", "", `Sitemap: ${cfg.pub}/sitemap.xml`, ""].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
