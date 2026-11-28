import { z } from "zod";

/** يطبّع رقم الجوال إلى صيغة دولية بدون + (مثل 966512345678). يقبل الأرقام السعودية بصيغها الشائعة وأرقامًا دولية تبدأ بـ +. */
export function normalizePhone(input: string): string | null {
  const ar = "٠١٢٣٤٥٦٧٨٩";
  let s = input.replace(/[٠-٩]/g, (c) => String(ar.indexOf(c))).replace(/[\s\-()]/g, "");
  if (s.startsWith("00")) s = "+" + s.slice(2);
  if (/^05\d{8}$/.test(s)) return "966" + s.slice(1);
  if (/^5\d{8}$/.test(s)) return "966" + s;
  if (/^\+?9665\d{8}$/.test(s)) return s.replace("+", "");
  if (/^\+[1-9]\d{7,14}$/.test(s) && !s.startsWith("+966")) return s.slice(1);
  return null;
}

export function maskPhone(phone: string): string {
  return phone.length > 6 ? `${phone.slice(0, 5)}•••${phone.slice(-2)}` : "•••";
}

export const customerNameSchema = z.string().trim()
  .min(2, "الاسم قصير جدًا").max(60, "الاسم طويل جدًا")
  .regex(/^[\p{L}\p{M}\s.'-]+$/u, "الاسم يجب أن يحتوي على حروف فقط");

export const createBookingSchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  slotStart: z.string().datetime(),
  name: customerNameSchema,
  phone: z.string().max(20).transform((v, ctx) => {
    const n = normalizePhone(v);
    if (!n) { ctx.addIssue({ code: "custom", message: "رقم الجوال غير صحيح. مثال: 05XXXXXXXX" }); return z.NEVER; }
    return n;
  }),
  consent: z.literal(true, { message: "يجب الموافقة على السياسات قبل الدفع" }),
  policyVersion: z.string().max(20),
});

/** حماية من حقن الصيغ عند فتح CSV في برامج الجداول. */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
