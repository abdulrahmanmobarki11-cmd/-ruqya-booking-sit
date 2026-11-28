import type { SiteContent } from "@/lib/content-defaults";
import type { Lang } from "./format";

/** نصوص المحتوى القابل للتعديل بلغة العميل (تعود للعربية إن كانت الإنجليزية فارغة). */
export function contentFor(c: SiteContent, lang: Lang) {
  const pick = (ar: string, en: string) => (lang === "en" && en?.trim() ? en : ar);
  return {
    serviceName: pick(c.serviceName, c.serviceNameEn),
    intro: pick(c.intro, c.introEn),
    howItWorks: pick(c.howItWorks, c.howItWorksEn),
    policy: pick(c.policy, c.policyEn),
    privacy: pick(c.privacy, c.privacyEn),
    contactText: pick(c.contactText, c.contactTextEn),
    attendanceNotes: pick(c.attendanceNotes, c.attendanceNotesEn),
    policyVersion: c.policyVersion,
  };
}
