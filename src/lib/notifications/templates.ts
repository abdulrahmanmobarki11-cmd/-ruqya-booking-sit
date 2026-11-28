import { formatDayAr, formatSar, formatTimeAr } from "@/lib/time";

export interface TemplateVars {
  service: string; reference: string; date: string; time: string; amount: string; contact: string;
}

export function renderTemplate(tpl: string, vars: Partial<TemplateVars>): string {
  return tpl.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k as keyof TemplateVars] ?? "") : m));
}

export function bookingVars(b: { reference: string; day: string; slot_start: Date; price_halalas: number }, service: string, contact: string): TemplateVars {
  return {
    service, reference: b.reference, date: formatDayAr(b.day), time: formatTimeAr(b.slot_start),
    amount: formatSar(b.price_halalas), contact: contact || "—",
  };
}

export function waLink(phone: string, text: string) {
  const p = phone.replace(/\D/g, "");
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
}

export const SAMPLE_VARS: TemplateVars = {
  service: "الرقية الشرعية — الشيخ علاء المباركي", reference: "RQ-ABCD-2345", date: "الأحد، 6 ديسمبر 2026",
  time: "7:40 مساءً", amount: "150 ريال", contact: "9665XXXXXXXX",
};
