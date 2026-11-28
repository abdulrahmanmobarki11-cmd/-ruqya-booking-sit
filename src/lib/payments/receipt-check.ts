/**
 * فحص آلي مبدئي لإيصال التحويل البنكي (PDF).
 *
 * ما يفعله: يقرأ نص الإيصال وبياناته الوصفية، ويتحقق من:
 *  - أن التحويل إلى الحساب المعتمد (الآيبان أو رقم الحساب)،
 *  - أن المبلغ يطابق المطلوب،
 *  - أن تاريخ التحويل ووقته بعد إنشاء الحجز وليس في المستقبل،
 *  - مؤشرات التعديل: برنامج تحرير، تعديل بعد الإنشاء، تحديثات متراكمة، ملف أُنشئ قبل الحجز.
 *
 * ما لا يستطيعه: لا يمكن إثبات أن الإيصال غير مزوّر من الملف وحده. النتيجة «مؤشرات» للمنسق،
 * والتأكيد النهائي يكون بمطابقة وصول المبلغ في كشف الحساب البنكي ثم زر «تم الدفع».
 * لا يُرسل أي جزء من الإيصال إلى أي جهة خارجية (ولا إلى مزوّد الذكاء الاصطناعي).
 */

export type CheckStatus = "pass" | "warn" | "fail" | "info";
export interface ReceiptCheck { key: "file" | "account" | "amount" | "date" | "deadline" | "beneficiary" | "editor" | "modified" | "increments" | "created" | "duplicate"; status: CheckStatus; note: string }
export type Verdict = "pass" | "review" | "fail" | "unreadable";

export interface ReceiptExpectation {
  iban: string;
  accountNumber: string;
  accountName: string;
  amountHalalas: number;
  /** وقت إنشاء طلب الحجز: لا يُقبل تحويل قبله */
  notBefore: Date;
  /** آخر موعد للسداد (اختياري) */
  deadline?: Date | null;
  now: Date;
}

export interface PdfFacts {
  text: string;
  pages: number;
  producer?: string | null;
  creator?: string | null;
  creationDate?: string | null; // صيغة PDF: D:YYYYMMDDHHmmSS+03'00'
  modDate?: string | null;
  eofCount: number;
  linearized: boolean;
}

export interface ReceiptAnalysis {
  verdict: Verdict;
  checks: ReceiptCheck[];
  extracted: {
    amounts: number[];
    dates: string[];
    ibans: string[];
    refs: string[];
    producer: string | null;
    creator: string | null;
    pages: number;
    textLength: number;
  };
}

const RIYADH_OFFSET_MIN = 180;
const TOLERANCE_MS = 30 * 60_000;
const EDITORS = /photoshop|illustrator|gimp|canva|microsoft[^a-z]*(word|excel|powerpoint)|libreoffice|openoffice|ilovepdf|smallpdf|sejda|pdfescape|pdf-xchange|phantompdf|nitro|pdfelement|wondershare|inkscape|pdf24|pdfcandy|pdffiller|dochub|acrobat pro|adobe acrobat(?! distiller)|pixelmator|affinity|corel/i;

export function normalizeDigits(s: string) {
  return s
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, ".").replace(/٬/g, ",");
}
const normArabic = (s: string) => s.replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[ً-ْـ]/g, "");

/** «D:20261128193000+03'00'» → Date */
export function parsePdfDate(s: string | null | undefined): Date | null {
  if (!s) return null;
  const m = /^D?:?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?([Zz+-])?(\d{2})?'?(\d{2})?'?/.exec(s.trim());
  if (!m) return null;
  const [, y, mo = "01", d = "01", h = "00", mi = "00", se = "00", sign, oh = "00", om = "00"] = m;
  let t = Date.UTC(+y, +mo - 1, +d, +h, +mi, +se);
  if (sign === "+" || sign === "-") t -= (sign === "+" ? 1 : -1) * (+oh * 60 + +om) * 60_000;
  return Number.isNaN(t) ? null : new Date(t);
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  يناير: 1, فبراير: 2, مارس: 3, ابريل: 4, مايو: 5, يونيو: 6, يوليو: 7, اغسطس: 8, سبتمبر: 9, اكتوبر: 10, نوفمبر: 11, ديسمبر: 12 };

interface FoundDate { at: Date; hasTime: boolean; label: string }

/** يستخرج التواريخ الميلادية (مع الوقت إن وُجد بجوارها) بتوقيت السعودية. */
export function extractDates(text: string): FoundDate[] {
  const out: FoundDate[] = [];
  const push = (y: number, m: number, d: number, idx: number, len: number) => {
    if (y < 2020 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return;
    const around = text.slice(Math.max(0, idx - 40), idx + len + 40);
    const tm = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM|am|pm|ص|م|صباحا|مساء)?/.exec(text.slice(idx + len, idx + len + 40)) ?? /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM|am|pm|ص|م|صباحا|مساء)?/.exec(around);
    let h = 0, mi = 0, hasTime = false;
    if (tm) {
      h = +tm[1]; mi = +tm[2]; hasTime = h <= 23 && mi <= 59;
      const ap = tm[4]?.toLowerCase();
      if (ap && (ap === "pm" || ap.startsWith("م")) && h < 12) h += 12;
      if (ap && (ap === "am" || ap.startsWith("ص")) && h === 12) h = 0;
      if (!hasTime) { h = 0; mi = 0; }
    }
    const at = new Date(Date.UTC(y, m - 1, d, h, mi) - RIYADH_OFFSET_MIN * 60_000);
    out.push({ at, hasTime, label: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}${hasTime ? ` ${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}` : ""}` });
  };
  for (const m of text.matchAll(/(?<!\d)(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/g)) push(+m[1], +m[2], +m[3], m.index!, m[0].length);
  for (const m of text.matchAll(/(?<!\d)(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?!\d)/g)) push(+m[3], +m[2], +m[1], m.index!, m[0].length);
  for (const m of text.matchAll(/(?<!\d)(\d{1,2})\s+([A-Za-z]{3,9}|[ء-ي]{4,7})\.?,?\s+(\d{4})(?!\d)/g)) {
    const mo = MONTHS[normArabic(m[2]).toLowerCase().slice(0, /[a-z]/i.test(m[2]) ? 3 : undefined)];
    if (mo) push(+m[3], mo, +m[1], m.index!, m[0].length);
  }
  return out;
}

const CURRENCY = /(SAR|SR|ر\.?\s?س|ريال|ريالا|ريالاً)/i;

/** مبالغ مالية محتملة: أرقام بخانات عشرية، أو أرقام بجوار رمز العملة. */
export function extractAmounts(text: string): number[] {
  const out = new Set<number>();
  // لا نعدّ أجزاء التواريخ والأوقات (2026-11-28، 19:30) مبالغ
  for (const m of text.matchAll(/(?<![\d.,\-/:])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{2}))?(?![\d]|\.\d|,\d{3}|\s?[-/:]\s?\d)/g)) {
    const val = Number(m[1].replace(/,/g, "") + (m[2] ? `.${m[2]}` : ""));
    if (!Number.isFinite(val) || val <= 0 || val > 1_000_000) continue;
    const before = text.slice(Math.max(0, m.index! - 6), m.index!), after = text.slice(m.index! + m[0].length, m.index! + m[0].length + 7);
    if (m[2] || CURRENCY.test(before) || CURRENCY.test(after)) out.add(val);
  }
  return [...out];
}

function maskTail(s: string) { return s.length > 8 ? `${s.slice(0, 4)}…${s.slice(-4)}` : s; }

/** يحلل حقائق PDF المستخرجة (دالة نقية قابلة للاختبار). */
export function analyzeFacts(f: PdfFacts, exp: ReceiptExpectation): ReceiptAnalysis {
  const checks: ReceiptCheck[] = [];
  const text = normalizeDigits(f.text).replace(/\s+/g, " ").trim();
  const compact = text.replace(/[\s\-–]/g, "").toUpperCase();
  const iban = exp.iban.replace(/\s/g, "").toUpperCase();
  const acc = exp.accountNumber.replace(/\D/g, "");
  const ibans = [...new Set(compact.match(/SA\d{22}/g) ?? [])];
  const amounts = extractAmounts(text);
  const dates = extractDates(text);
  const refs = [...new Set((text.match(/(?<!\d)\d{10,30}(?!\d)/g) ?? []).filter((r) => r !== acc && !iban.includes(r)))].slice(0, 20);
  const extracted = {
    amounts, dates: dates.map((d) => d.label), ibans: ibans.map(maskTail), refs,
    producer: f.producer ?? null, creator: f.creator ?? null, pages: f.pages, textLength: text.length,
  };

  if (text.length < 20) {
    return {
      verdict: "unreadable", extracted,
      checks: [{ key: "file", status: "warn", note: "الإيصال بلا نص قابل للقراءة (صورة أو مسح ضوئي)؛ تعذّر الفحص الآلي — راجعه يدويًا وطابقه مع كشف الحساب." }],
    };
  }

  // 1) الحساب المستفيد
  if (!iban && !acc) checks.push({ key: "account", status: "warn", note: "لم يُضبط الحساب البنكي المعتمد في الإعدادات، فتعذّر التحقق من الحساب المستفيد." });
  else if (iban && compact.includes(iban)) checks.push({ key: "account", status: "pass", note: "الآيبان في الإيصال يطابق الحساب المعتمد." });
  else if (acc && compact.includes(acc)) checks.push({ key: "account", status: "pass", note: "رقم الحساب في الإيصال يطابق الحساب المعتمد." });
  else {
    const tails = [iban.slice(-4), acc.slice(-4)].filter((x) => x.length === 4);
    const masked = tails.some((t) => new RegExp(`[*Xx•●·]{2,}\\d{0,6}${t}`).test(compact));
    if (masked) checks.push({ key: "account", status: "warn", note: "الحساب المستفيد مخفي جزئيًا في الإيصال، وآخر 4 أرقام تطابق الحساب المعتمد. تحقق من وصول المبلغ." });
    else checks.push({ key: "account", status: "fail", note: `لم يُعثر على آيبان أو رقم الحساب المعتمد في الإيصال${ibans.length ? ` (ظهر: ${ibans.map(maskTail).join("، ")})` : ""}. قد يكون التحويل لحساب آخر.` });
  }

  // 2) المبلغ
  const want = exp.amountHalalas / 100;
  if (amounts.some((a) => Math.abs(a - want) < 0.005)) checks.push({ key: "amount", status: "pass", note: `المبلغ ${want} ريال موجود في الإيصال.` });
  else if (!amounts.length) checks.push({ key: "amount", status: "warn", note: `لم يُعثر على مبلغ واضح في الإيصال (المطلوب ${want} ريال).` });
  else if (amounts.some((a) => a > want)) checks.push({ key: "amount", status: "warn", note: `لم يظهر المبلغ المطلوب (${want} ريال) بالضبط؛ ظهرت مبالغ: ${amounts.join("، ")}.` });
  else checks.push({ key: "amount", status: "fail", note: `المبلغ في الإيصال (${amounts.join("، ")}) أقل من المطلوب (${want} ريال).` });

  // 3) التاريخ والوقت
  const lo = exp.notBefore.getTime() - TOLERANCE_MS, hi = exp.now.getTime() + 15 * 60_000;
  const dayOf = (d: Date) => new Date(d.getTime() + RIYADH_OFFSET_MIN * 60_000).toISOString().slice(0, 10);
  const inWindow = dates.filter((d) => d.hasTime ? d.at.getTime() >= lo && d.at.getTime() <= hi : dayOf(d.at) >= dayOf(exp.notBefore) && dayOf(d.at) <= dayOf(exp.now));
  if (!dates.length) checks.push({ key: "date", status: "warn", note: "لم يُعثر على تاريخ التحويل في الإيصال." });
  else if (inWindow.length) {
    const best = inWindow.find((d) => d.hasTime) ?? inWindow[0];
    checks.push({ key: "date", status: best.hasTime ? "pass" : "warn", note: best.hasTime ? `تاريخ ووقت التحويل (${best.label}) بعد إنشاء الحجز.` : `تاريخ التحويل (${best.label}) مقبول، لكن لم يظهر وقت التحويل.` });
    if (exp.deadline && best.hasTime && best.at.getTime() > exp.deadline.getTime() + TOLERANCE_MS) {
      checks.push({ key: "deadline", status: "warn", note: "التحويل بعد انتهاء مهلة السداد." });
    }
  } else if (dates.every((d) => (d.hasTime ? d.at.getTime() < lo : dayOf(d.at) < dayOf(exp.notBefore)))) {
    checks.push({ key: "date", status: "fail", note: `تاريخ الإيصال (${dates[0].label}) قبل إنشاء الحجز — قد يكون إيصالًا قديمًا أو لحجز آخر.` });
  } else {
    checks.push({ key: "date", status: "fail", note: `تاريخ الإيصال (${dates.map((d) => d.label).join("، ")}) غير منطقي (في المستقبل أو خارج فترة الحجز).` });
  }

  // 4) اسم المستفيد (معلومة فقط: قراءة العربية من PDF قد تكون مقلوبة أو مجزأة)
  const words = normArabic(exp.accountName).split(/\s+/).filter((w) => w.length >= 4);
  const nt = normArabic(text);
  const found = words.filter((w) => nt.includes(w) || nt.includes([...w].reverse().join("")));
  if (words.length) checks.push({ key: "beneficiary", status: "info", note: found.length ? `اسم المستفيد يظهر في الإيصال (${found.join("، ")}).` : "تعذّر قراءة اسم المستفيد آليًا (طبيعي في بعض الإيصالات العربية)." });

  // 5) مؤشرات التعديل
  const tool = [f.producer, f.creator].filter(Boolean).join(" / ");
  if (tool && EDITORS.test(tool)) checks.push({ key: "editor", status: "warn", note: `الملف أُنشئ أو حُفظ ببرنامج تحرير/تحويل (${tool}) وليس من تطبيق البنك مباشرة على الأرجح.` });
  const cd = parsePdfDate(f.creationDate), md = parsePdfDate(f.modDate);
  if (cd && md && md.getTime() - cd.getTime() > 2 * 60_000) checks.push({ key: "modified", status: "warn", note: `الملف عُدِّل بعد إنشائه بنحو ${Math.round((md.getTime() - cd.getTime()) / 60_000)} دقيقة.` });
  if (f.eofCount > (f.linearized ? 2 : 1)) checks.push({ key: "increments", status: "warn", note: "الملف يحتوي تحديثات لاحقة متراكمة (قد يدل على تعديل بعد الإنشاء)." });
  if (cd && cd.getTime() < lo) checks.push({ key: "created", status: "warn", note: "الملف أُنشئ قبل إنشاء الحجز." });

  const verdict: Verdict = checks.some((c) => c.status === "fail") ? "fail" : checks.some((c) => c.status === "warn") ? "review" : "pass";
  return { verdict, checks, extracted };
}

export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

export class ReceiptFileError extends Error {}

/** يقرأ ملف PDF ويستخرج حقائقه (بلا تنفيذ أي سكربت داخل الملف). */
export async function readPdfFacts(buf: Buffer): Promise<PdfFacts> {
  if (buf.length === 0) throw new ReceiptFileError("الملف فارغ");
  if (buf.length > MAX_RECEIPT_BYTES) throw new ReceiptFileError("حجم الملف يتجاوز 5 ميجابايت");
  if (buf.subarray(0, 1024).indexOf("%PDF-") === -1) throw new ReceiptFileError("يُقبل ملف PDF فقط");
  const raw = buf.toString("latin1");
  const eofCount = (raw.match(/%%EOF/g) ?? []).length;
  const linearized = /\/Linearized\s/.test(raw.slice(0, 2048));
  const { getDocumentProxy, extractText, getMeta } = await import("unpdf");
  const work = (async () => {
    const pdf = await getDocumentProxy(new Uint8Array(buf), { disableFontFace: true, useSystemFonts: false, stopAtErrors: false, verbosity: 0 });
    if (pdf.numPages > 5) throw new ReceiptFileError("الإيصال يجب ألا يتجاوز 5 صفحات");
    const [{ text }, meta] = await Promise.all([extractText(pdf, { mergePages: true }), getMeta(pdf)]);
    const info = meta.info as unknown as Record<string, unknown>;
    const str = (k: string) => (typeof info[k] === "string" ? (info[k] as string) : null);
    return { text, pages: pdf.numPages, producer: str("Producer"), creator: str("Creator"), creationDate: str("CreationDate"), modDate: str("ModDate"), eofCount, linearized };
  })();
  const timeout = new Promise<never>((_, rej) => setTimeout(() => rej(new ReceiptFileError("تعذّرت قراءة الملف")), 15_000));
  try {
    return await Promise.race([work, timeout]);
  } catch (e) {
    if (e instanceof ReceiptFileError) throw e;
    throw new ReceiptFileError("تعذّرت قراءة ملف PDF. تأكد أنه الإيصال الأصلي من تطبيق البنك.");
  }
}

export async function analyzeReceipt(buf: Buffer, exp: ReceiptExpectation): Promise<ReceiptAnalysis> {
  return analyzeFacts(await readPdfFacts(buf), exp);
}

export const VERDICT_AR: Record<Verdict, string> = {
  pass: "مطابق مبدئيًا",
  review: "يحتاج مراجعة",
  fail: "غير مطابق",
  unreadable: "تعذّر الفحص الآلي",
};
