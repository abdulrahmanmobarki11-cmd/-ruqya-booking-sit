import "server-only";

export const isProduction = process.env.NODE_ENV === "production";

import { siteConfig } from "@/lib/site";

function mustBeHttps(url: string, name: string) {
  if (isProduction && !url.startsWith("https://") && process.env.ALLOW_INSECURE_APP_URL !== "true") {
    throw new Error(`${name} يجب أن يبدأ بـ https:// في بيئة الإنتاج`);
  }
  return url;
}
/** رابط واجهة العميل العام (PUBLIC_SITE_URL، أو APP_URL للتوافق مع الإعداد السابق). */
export function appUrl(): string { return mustBeHttps(siteConfig().pub, "PUBLIC_SITE_URL"); }
export const publicUrl = appUrl;
/** رابط واجهة المنسق (COORDINATOR_SITE_URL، وإلا نفس رابط العميل مع /coordinator). */
export function coordinatorUrl(): string { return mustBeHttps(siteConfig().coord, "COORDINATOR_SITE_URL"); }

/** حالة التكاملات (قيم منطقية فقط — لا تُعرض الأسرار أبدًا). */
export function integrationStatus() {
  const pay = process.env.PAYMENT_PROVIDER ?? "mock";
  return {
    payment: {
      provider: pay,
      configured: pay === "mock" ? true : pay === "moyasar" ? Boolean(process.env.MOYASAR_SECRET_KEY && process.env.MOYASAR_WEBHOOK_SECRET) : false,
      isTestMode: pay === "mock" || (process.env.MOYASAR_SECRET_KEY ?? "").startsWith("sk_test_"),
      verified: pay === "moyasar" ? process.env.MOYASAR_INTEGRATION_VERIFIED === "true" : pay === "mock",
    },
    whatsapp: {
      provider: process.env.WHATSAPP_PROVIDER ?? "none",
      configured: process.env.WHATSAPP_PROVIDER === "cloud_api" &&
        Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_API_VERSION && process.env.WHATSAPP_TEMPLATE_CONFIRMATION),
    },
    ai: {
      provider: process.env.AI_PROVIDER ?? "none",
      configured: process.env.AI_PROVIDER === "anthropic" && Boolean(process.env.ANTHROPIC_API_KEY),
      model: process.env.AI_MODEL || "claude-opus-5-5",
    },
    encryptionKey: Boolean(process.env.APP_ENCRYPTION_KEY),
    cronSecret: Boolean(process.env.CRON_SECRET),
  };
}
