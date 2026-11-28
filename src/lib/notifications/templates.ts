import { formatDayAr, formatSar, formatTimeAr, formatWhenAr } from "@/lib/time";

export interface TemplateVars {
  service: string; reference: string; date: string; time: string; amount: string; contact: string;
  name: string; attendance: string; deadline: string; bank: string; link: string;
}

export function renderTemplate(tpl: string, vars: Partial<TemplateVars>): string {
  return tpl.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k as keyof TemplateVars] ?? "") : m));
}

export function bookingVars(
  b: { reference: string; day: string; slot_start: Date; price_halalas: number; customer_name?: string; payment_due_at?: Date | null },
  service: string, contact: string, extra: { attendance?: string; bank?: string; link?: string } = {},
): TemplateVars {
  return {
    service, reference: b.reference, date: formatDayAr(b.day), time: formatTimeAr(b.slot_start),
    amount: formatSar(b.price_halalas), contact: contact || "—",
    name: b.customer_name ?? "", attendance: extra.attendance ?? "",
    deadline: b.payment_due_at ? `${formatWhenAr(b.payment_due_at)} (بتوقيت السعودية)` : "—",
    bank: extra.bank ? `بيانات التحويل:\n${extra.bank}` : "", link: extra.link ?? "",
  };
}

export function waLink(phone: string, text: string) {
  const p = phone.replace(/\D/g, "");
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
}

export const SAMPLE_VARS: TemplateVars = {
  service: "الرقية الشرعية — الشيخ علاء المباركي", reference: "RQ-ABCD-2345", date: "الأحد، 6 ديسمبر 2026",
  time: "7:40 مساءً", amount: "150 ريال", contact: "9665XXXXXXXX",
  name: "محمد عبدالله أحمد", attendance: "• يُرجى الحضور قبل موعدك بربع ساعة.\n• يُرجى عدم التأخر عن موعدك أكثر من 15 دقيقة.",
  deadline: "السبت، 5 ديسمبر 2026 10:30 م (بتوقيت السعودية)", bank: "بيانات التحويل:\nالبنك: …\nالآيبان: SA…", link: "https://example.com/book",
};
