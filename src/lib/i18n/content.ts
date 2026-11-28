import type { SiteContent } from "@/lib/content-defaults";
import type { Lang } from "./format";

/** يستبدل {price} بسعر الجلسة الحالي (من الإعدادات) حتى لا يختلف النص عن السعر الفعلي. */
export function withPrice(text: string, priceLabel?: string) {
  return priceLabel ? text.replaceAll("{price}", priceLabel) : text;
}

/** نصوص المحتوى القابل للتعديل بلغة العميل (تعود للعربية إن كانت الإنجليزية فارغة). */
export function contentFor(c: SiteContent, lang: Lang, priceLabel?: string) {
  const pick = (ar: string, en: string) => withPrice(lang === "en" && en?.trim() ? en : (ar ?? ""), priceLabel);
  return {
    serviceName: pick(c.serviceName, c.serviceNameEn),
    intro: pick(c.intro, c.introEn),
    howItWorks: pick(c.howItWorks, c.howItWorksEn),
    policy: pick(c.policy, c.policyEn),
    privacy: pick(c.privacy, c.privacyEn),
    contactText: pick(c.contactText, c.contactTextEn),
    attendanceNotes: pick(c.attendanceNotes, c.attendanceNotesEn),
    aboutSheikh: pick(c.aboutSheikh, c.aboutSheikhEn),
    ruqyahMethod: pick(c.ruqyahMethod, c.ruqyahMethodEn),
    sessionInfo: pick(c.sessionInfo, c.sessionInfoEn),
    faq: pick(c.faq, c.faqEn),
    policyVersion: c.policyVersion,
  };
}
