import { z } from "zod";

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
/** يحوّل الأرقام العربية/الفارسية إلى لاتينية. */
export function toLatinDigits(s: string): string {
  return s.replace(/[٠-٩]/g, (c) => String(AR_DIGITS.indexOf(c))).replace(/[۰-۹]/g, (c) => String(FA_DIGITS.indexOf(c)));
}

/** رقم الهوية/الإقامة: 10 أرقام بالضبط، يبدأ بـ 1 (هوية وطنية) أو 2 (إقامة). */
export function normalizeNationalId(input: string): string | null {
  const s = toLatinDigits(input).replace(/\s/g, "");
  return /^[12]\d{9}$/.test(s) ? s : null;
}

export function maskNationalId(id: string): string {
  return id.length === 10 ? `${id[0]}•••••${id.slice(-4)}` : "•••";
}

/** يطبّع رقم الجوال إلى صيغة دولية بدون + (مثل 966512345678). يقبل الأرقام السعودية بصيغها الشائعة وأرقامًا دولية تبدأ بـ +. */
export function normalizePhone(input: string): string | null {
  let s = toLatinDigits(input).replace(/[\s\-()]/g, "");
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
  .max(80, "الاسم طويل جدًا")
  .regex(/^[\p{L}\p{M}\s.'-]+$/u, "الاسم يجب أن يحتوي على حروف فقط")
  .transform((v) => v.replace(/\s+/g, " "))
  .refine((v) => v.split(" ").filter((w) => w.length >= 2).length >= 3, "يرجى كتابة الاسم الثلاثي للمريض");

export const createBookingSchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  slotStart: z.string().datetime(),
  name: customerNameSchema,
  phone: z.string().max(20).transform((v, ctx) => {
    const n = normalizePhone(v);
    if (!n) { ctx.addIssue({ code: "custom", message: "رقم الجوال غير صحيح. مثال: 05XXXXXXXX" }); return z.NEVER; }
    return n;
  }),
  age: z.union([z.number(), z.string()]).transform((v, ctx) => {
    const n = Number(toLatinDigits(String(v)).trim());
    if (!Number.isInteger(n) || n < 0 || n > 120 || String(v).trim() === "") { ctx.addIssue({ code: "custom", message: "يرجى إدخال عمر المريض بالسنوات" }); return z.NEVER; }
    return n;
  }),
  nationalId: z.string().max(20).transform((v, ctx) => {
    const n = normalizeNationalId(v);
    if (!n) { ctx.addIssue({ code: "custom", message: "رقم الهوية أو الإقامة يجب أن يكون 10 أرقام ويبدأ بالرقم 1 أو 2" }); return z.NEVER; }
    return n;
  }),
  consent: z.literal(true, { message: "يجب الموافقة على السياسات قبل الدفع" }),
  policyVersion: z.string().max(20),
});

const ageSchema = z.union([z.number(), z.string()]).transform((v, ctx) => {
  const n = Number(toLatinDigits(String(v)).trim());
  if (!Number.isInteger(n) || n < 0 || n > 120 || String(v).trim() === "") { ctx.addIssue({ code: "custom", message: "يرجى إدخال عمر المريض بالسنوات" }); return z.NEVER; }
  return n;
});
const nationalIdSchema = z.string().max(20).transform((v, ctx) => {
  const n = normalizeNationalId(v);
  if (!n) { ctx.addIssue({ code: "custom", message: "رقم الهوية أو الإقامة يجب أن يكون 10 أرقام ويبدأ بالرقم 1 أو 2" }); return z.NEVER; }
  return n;
});

/** طلب حجز لمريض أو أكثر: جوال واحد، ولكل مريض اسم ثلاثي وعمر وهوية. */
export const createGroupSchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  slotStart: z.string().datetime(),
  phone: createBookingSchema.shape.phone,
  patients: z.array(z.object({ name: customerNameSchema, age: ageSchema, nationalId: nationalIdSchema })).min(1).max(10),
  consent: z.literal(true, { message: "يجب الموافقة على السياسات قبل الدفع" }),
  policyVersion: z.string().max(20),
});

/** آيبان سعودي: 24 خانة تبدأ بـ SA، مع تحقق الرقم الضابط (ISO 13616 / mod 97). */
export function isValidSaIban(iban: string) {
  const s = iban.replace(/\s/g, "").toUpperCase();
  if (!/^SA\d{22}$/.test(s)) return false;
  const r = s.slice(4) + s.slice(0, 4);
  let rem = 0;
  for (const ch of r) for (const dgt of String(parseInt(ch, 36))) rem = (rem * 10 + Number(dgt)) % 97;
  return rem === 1;
}

/** حماية من حقن الصيغ عند فتح CSV في برامج الجداول. */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
