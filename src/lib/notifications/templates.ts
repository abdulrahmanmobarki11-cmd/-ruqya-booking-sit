import { fmtDay, fmtSar, fmtTime, fmtWhen, type Lang } from "@/lib/i18n/format";

export interface TemplateVars {
  service: string; reference: string; date: string; time: string; amount: string; contact: string;
  name: string; attendance: string; deadline: string; bank: string; link: string; location: string;
  /** سعر الجلسة الواحدة، وقائمة المرضى في الطلب، وبيانات الحساب البنكي ورابط رفع الإيصال */
  price: string; patients: string; bankName: string; accountName: string; accountNumber: string; iban: string;
  hours: string; receiptLink: string;
}

export function renderTemplate(tpl: string, vars: Partial<TemplateVars>): string {
  return tpl.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k as keyof TemplateVars] ?? "") : m));
}

export const SAMPLE_VARS_EN: TemplateVars = {
  service: "Ruqyah — Sheikh Alaa Al-Mubaraki", reference: "RQ-ABCD-2345", date: "Sunday, 6 December 2026 — 26 Jumada II 1448 AH",
  time: "7:40 PM", amount: "SAR 150", contact: "9665XXXXXXXX", name: "Mohammed Abdullah Ahmed",
  attendance: "• Please arrive 15 minutes before your appointment.\n• Please do not be more than 15 minutes late.",
  deadline: "Saturday, 5 December, 10:30 PM (Saudi Arabia time)", bank: "Bank transfer details:\nBank: …\nIBAN: SA…", link: "https://example.com/book",
  location: "https://maps.app.goo.gl/…",
  price: "SAR 150", patients: "1) Mohammed Abdullah Ahmed — 7:40 PM\n2) Abdullah Mohammed Ahmed — 7:50 PM", bankName: "Al Rajhi Bank",
  accountName: "…", accountNumber: "…", iban: "SA…", hours: "6", receiptLink: "https://example.com/booking/status?…",
};

export function bookingVars(
  b: { reference: string; day: string; slot_start: Date; price_halalas: number; customer_name?: string; payment_due_at?: Date | null },
  service: string, contact: string,
  extra: Partial<Pick<TemplateVars, "attendance" | "bank" | "link" | "location" | "price" | "patients" | "bankName" | "accountName" | "accountNumber" | "iban" | "hours" | "receiptLink">> & { amountHalalas?: number } = {},
  lang: Lang = "ar",
): TemplateVars {
  return {
    service, reference: b.reference, date: fmtDay(b.day, lang), time: fmtTime(b.slot_start, lang),
    amount: fmtSar(extra.amountHalalas ?? b.price_halalas, lang), contact: contact || "—",
    name: b.customer_name ?? "", attendance: extra.attendance ?? "",
    deadline: b.payment_due_at ? `${fmtWhen(b.payment_due_at, lang)} ${lang === "ar" ? "(بتوقيت السعودية)" : "(Saudi Arabia time)"}` : "—",
    bank: extra.bank ? `${lang === "ar" ? "بيانات التحويل" : "Bank transfer details"}:\n${extra.bank}` : "", link: extra.link ?? "",
    location: extra.location || "—",
    price: extra.price ?? fmtSar(b.price_halalas, lang), patients: extra.patients ?? "",
    bankName: extra.bankName ?? "", accountName: extra.accountName ?? "", accountNumber: extra.accountNumber ?? "", iban: extra.iban ?? "",
    hours: extra.hours ?? "", receiptLink: extra.receiptLink ?? "",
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
  location: "https://maps.app.goo.gl/…",
  price: "150 ريال", patients: "1) محمد عبدالله أحمد — 7:40 مساءً\n2) عبدالله محمد أحمد — 7:50 مساءً", bankName: "بنك الراجحي",
  accountName: "…", accountNumber: "…", iban: "SA…", hours: "6", receiptLink: "https://example.com/booking/status?…",
};
