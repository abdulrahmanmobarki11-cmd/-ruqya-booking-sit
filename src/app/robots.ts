import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/env";

export const dynamic = "force-dynamic";

/** أثناء التجربة (SITE_NOINDEX=true) يُمنع الفهرسة كليًا؛ بعد الإطلاق تُفهرس صفحات العميل العامة فقط. */
export default function robots(): MetadataRoute.Robots {
  if (process.env.SITE_NOINDEX === "true") return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: ["/", "/book", "/service", "/policy", "/privacy", "/contact"], disallow: ["/coordinator", "/api", "/booking", "/pay", "/payment", "/lang"] }],
    host: appUrl(),
  };
}
