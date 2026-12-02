import { siteConfig } from "@/lib/site";
import { PUBLIC_PAGES, urlFor } from "@/lib/seo";

export const dynamic = "force-dynamic";

/** خريطة الموقع: صفحات العميل العامة فقط، بالعربية والإنجليزية مع روابط hreflang. لا تتضمن لوحة المنسق ولا روابط الحجز. */
export function GET(req: Request) {
  const cfg = siteConfig();
  if (cfg.split && (req.headers.get("host") ?? "").toLowerCase() === cfg.coordHost) return new Response("Not found", { status: 404 });
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const alt = (path: string) => ["ar", "en"].map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${esc(urlFor(path, l as "ar" | "en"))}"/>`).join("")
    + `<xhtml:link rel="alternate" hreflang="x-default" href="${esc(urlFor(path, "ar"))}"/>`;
  const urls = PUBLIC_PAGES.flatMap((path) => (["ar", "en"] as const).map((l) =>
    `<url><loc>${esc(urlFor(path, l))}</loc>${alt(path)}<changefreq>${path === "/" || path === "/book" ? "daily" : "monthly"}</changefreq></url>`));
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>\n`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
