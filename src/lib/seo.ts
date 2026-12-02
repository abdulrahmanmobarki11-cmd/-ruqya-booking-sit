import "server-only";
import type { Metadata } from "next";
import type { Lang } from "@/lib/i18n/format";
import { siteConfig } from "@/lib/site";

/**
 * تهيئة صفحات العميل العامة لمحركات البحث: عنوان ووصف لكل صفحة، رابط canonical، hreflang للعربية والإنجليزية،
 * وOpen Graph للمشاركة. لكل لغة عنوان مستقل: العربية بلا معامل، والإنجليزية ?lang=en.
 * لا تَعِد هذه التهيئة بالفهرسة أو الترتيب؛ محركات البحث هي التي تقرر.
 */
export const PUBLIC_PAGES = ["/", "/book", "/service", "/contact", "/policy", "/privacy"] as const;
export type PublicPage = (typeof PUBLIC_PAGES)[number];

export const SITE_NAME = { ar: "الرقية الشرعية — الشيخ علاء المباركي", en: "Ruqyah — Sheikh Alaa Al-Mubaraki" } as const;

const PAGES: Record<PublicPage, Record<Lang, { title: string; description: string }>> = {
  "/": {
    ar: { title: SITE_NAME.ar, description: "احجز جلسة رقية شرعية فردية وخاصة مع الشيخ علاء المباركي: قراءة فردية مدتها 10 دقائق، ومواعيد مرتبة حول أوقات الصلاة، والحجز من الجوال." },
    en: { title: SITE_NAME.en, description: "Book a private, individual Ruqyah session with Sheikh Alaa Al-Mubaraki: a 10-minute individual reading, with appointments arranged around prayer times, booked from your phone." },
  },
  "/book": {
    ar: { title: "حجز موعد", description: "اختر أقرب موعد متاح لجلسة الرقية الفردية، واحجز لشخص أو أكثر بمواعيد متتالية ورقم جوال واحد." },
    en: { title: "Book an appointment", description: "Choose the next available time for an individual Ruqyah session, for one or more people, with consecutive appointments and one mobile number." },
  },
  "/service": {
    ar: { title: "تفاصيل الخدمة والأسئلة الشائعة", description: "نبذة عن الشيخ علاء المباركي، ومنهج الرقية الشرعية، وطبيعة الجلسة الفردية، والأسئلة الشائعة." },
    en: { title: "Service details and FAQ", description: "About Sheikh Alaa Al-Mubaraki, the Ruqyah method, what an individual session includes, and frequently asked questions." },
  },
  "/contact": {
    ar: { title: "التواصل وخدمة العملاء", description: "التواصل مع خدمة العملاء عبر واتساب، وساعات الرد على الاستفسارات، وموقع الرقية على الخريطة." },
    en: { title: "Contact and customer service", description: "Contact customer service on WhatsApp, inquiry hours, and the location on the map." },
  },
  "/policy": {
    ar: { title: "سياسة الحجز والتأجيل والاسترداد", description: "شروط الحجز والدفع بالتحويل البنكي، وتعليمات الحضور، وطلبات التأجيل والاسترداد." },
    en: { title: "Booking, rescheduling and refund policy", description: "Booking and bank-transfer payment terms, attendance instructions, and rescheduling and refund requests." },
  },
  "/privacy": {
    ar: { title: "سياسة الخصوصية", description: "ما البيانات التي نجمعها عند الحجز، وكيف نحميها ونستخدمها، وحقوقك." },
    en: { title: "Privacy policy", description: "What information we collect when you book, how we protect and use it, and your rights." },
  },
};

export function urlFor(path: string, lang: Lang, base = siteConfig().pub) {
  return `${base}${path === "/" ? "/" : path}${lang === "en" ? "?lang=en" : ""}`;
}

export function noindexAll() { return process.env.SITE_NOINDEX === "true"; }

/** بيانات meta لصفحة عامة بلغة العرض. */
export function pageMeta(path: PublicPage, lang: Lang): Metadata {
  const p = PAGES[path][lang];
  const url = urlFor(path, lang);
  return {
    title: path === "/" ? { absolute: p.title } : p.title,
    description: p.description,
    alternates: {
      canonical: url,
      languages: { ar: urlFor(path, "ar"), en: urlFor(path, "en"), "x-default": urlFor(path, "ar") },
    },
    openGraph: {
      type: "website", url, title: p.title, description: p.description, siteName: SITE_NAME[lang],
      locale: lang === "en" ? "en_US" : "ar_SA", alternateLocale: [lang === "en" ? "ar_SA" : "en_US"],
      images: [{ url: "/og.png", width: 1200, height: 630, alt: SITE_NAME[lang] }],
    },
    twitter: { card: "summary_large_image", title: p.title, description: p.description, images: ["/og.png"] },
  };
}

/** بيانات منظمة (Schema.org) للخدمة: معلومات مؤكدة فقط — بلا عنوان ولا تقييمات ولا ادعاءات علاجية. */
export function serviceJsonLd(o: { lang: Lang; description: string; priceSar: number }) {
  const base = siteConfig().pub;
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: SITE_NAME[o.lang],
    serviceType: o.lang === "en" ? "Ruqyah (individual Quran recitation session)" : "الرقية الشرعية (جلسة قراءة فردية)",
    description: o.description,
    url: urlFor("/", o.lang, base),
    provider: { "@type": "Person", name: o.lang === "en" ? "Sheikh Alaa Al-Mubaraki" : "الشيخ علاء المباركي" },
    areaServed: { "@type": "City", name: o.lang === "en" ? "Jeddah" : "جدة" },
    availableLanguage: ["ar", "en"],
    offers: {
      "@type": "Offer", price: String(o.priceSar), priceCurrency: "SAR", url: urlFor("/book", o.lang, base),
      description: o.lang === "en" ? "One individual reading session of 10 minutes for one patient" : "جلسة قراءة فردية مدتها 10 دقائق لمريض واحد",
    },
  };
}

export function faqJsonLd(items: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((x) => ({ "@type": "Question", name: x.q, acceptedAnswer: { "@type": "Answer", text: x.a } })),
  };
}

/** يحوّل نص الأسئلة الشائعة («## سؤال» ثم الجواب) إلى أزواج. */
export function parseFaq(text: string) {
  const out: { q: string; a: string }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("## ")) out.push({ q: line.slice(3).trim(), a: "" });
    else if (line && out.length) out[out.length - 1].a += (out[out.length - 1].a ? " " : "") + line.replace(/^[-•]\s+/, "");
  }
  return out.filter((x) => x.q && x.a);
}
