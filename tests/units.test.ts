import { describe, expect, it } from "vitest";
import { base32Encode, totpAt, verifyTotp } from "@/lib/auth/totp";
import { hashPassword, passwordProblems, verifyPassword } from "@/lib/auth/password";
import { createBookingSchema, csvCell, normalizeNationalId, normalizePhone } from "@/lib/validation";
import { renderTemplate } from "@/lib/notifications/templates";
import { permissionsFor } from "@/lib/auth/permissions";

describe("TOTP (RFC 6238)", () => {
  const secret = base32Encode(Buffer.from("12345678901234567890"));
  it("متجه اختبار RFC عند 59 ثانية", () => {
    expect(totpAt(secret, Math.floor(59 / 30))).toBe("287082");
  });
  it("يقبل الرمز الحالي ويرفض الخاطئ", () => {
    const now = 1_700_000_000_000;
    expect(verifyTotp(secret, totpAt(secret, Math.floor(now / 30000)), now)).toBe(true);
    expect(verifyTotp(secret, "000000", now)).toBe(false);
    expect(verifyTotp(secret, "abc", now)).toBe(false);
  });
});

describe("كلمات المرور", () => {
  it("تجزئة وتحقق", async () => {
    const h = await hashPassword("CorrectHorse42x");
    expect(await verifyPassword("CorrectHorse42x", h)).toBe(true);
    expect(await verifyPassword("wrong", h)).toBe(false);
    expect(h).not.toContain("CorrectHorse");
  });
  it("سياسة القوة", () => {
    expect(passwordProblems("short1")).not.toBeNull();
    expect(passwordProblems("longenoughpassword")).not.toBeNull();
    expect(passwordProblems("longenough123pass")).toBeNull();
  });
});

describe("التحقق من المدخلات", () => {
  it("تطبيع أرقام الجوال", () => {
    expect(normalizePhone("0512345678")).toBe("966512345678");
    expect(normalizePhone("٠٥١٢٣٤٥٦٧٨")).toBe("966512345678");
    expect(normalizePhone("+966 51 234 5678")).toBe("966512345678");
    expect(normalizePhone("00971501234567")).toBe("971501234567");
    expect(normalizePhone("12345")).toBeNull();
    expect(normalizePhone("0412345678")).toBeNull();
  });
  it("رقم الهوية/الإقامة: 10 أرقام ويبدأ بـ 1 أو 2", () => {
    expect(normalizeNationalId("1012345678")).toBe("1012345678");
    expect(normalizeNationalId("٢٠١٢٣٤٥٦٧٨")).toBe("2012345678");
    expect(normalizeNationalId("3012345678")).toBeNull();
    expect(normalizeNationalId("101234567")).toBeNull();
    expect(normalizeNationalId("10123456789")).toBeNull();
    expect(normalizeNationalId("10123456a8")).toBeNull();
  });
  it("كل حقول المريض إلزامية والاسم ثلاثي", () => {
    const ok = { day: "2026-12-06", slotStart: "2026-12-06T13:50:00.000Z", name: "محمد عبدالله أحمد", phone: "0512345678", age: "35", nationalId: "1012345678", consent: true, policyVersion: "2" };
    expect(createBookingSchema.safeParse(ok).success).toBe(true);
    expect(createBookingSchema.safeParse({ ...ok, name: "محمد أحمد" }).success).toBe(false);
    expect(createBookingSchema.safeParse({ ...ok, age: "" }).success).toBe(false);
    expect(createBookingSchema.safeParse({ ...ok, age: "130" }).success).toBe(false);
    expect(createBookingSchema.safeParse({ ...ok, nationalId: "" }).success).toBe(false);
    expect(createBookingSchema.safeParse({ ...ok, nationalId: "5012345678" }).success).toBe(false);
    const { age: _a, ...noAge } = ok; void _a;
    expect(createBookingSchema.safeParse(noAge).success).toBe(false);
  });
  it("حماية CSV من حقن الصيغ", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
  });
  it("القوالب", () => {
    expect(renderTemplate("رقم {reference} {unknown}", { reference: "RQ-1" })).toBe("رقم RQ-1 {unknown}");
  });
});

describe("الصلاحيات", () => {
  it("دور واحد: المنسق بكل الصلاحيات", () => {
    const c = permissionsFor("coordinator");
    for (const p of ["refunds.execute", "security.manage", "bookings.manage", "users.manage", "schedule.manage", "content.publish"] as const) expect(c.has(p)).toBe(true);
  });
});

import { DEFAULT_SUPPORT_HOURS, describeSupportHours, inquiryOnlyNote, isNonBookingDay, isWithinSupportHours } from "@/lib/support-hours";
import { DEFAULT_CONTENT } from "@/lib/content-defaults";
import { contentFor } from "@/lib/i18n/content";
import { DEFAULT_SCHEDULE } from "@/lib/schedule/defaults";
import { validateScheduleConfig } from "@/lib/schedule/generate";

describe("ساعات خدمة العملاء على واتساب", () => {
  it("تعرض الأيام والأوقات باللغتين", () => {
    expect(describeSupportHours(DEFAULT_SUPPORT_HOURS, "ar")).toEqual([
      "الأحد إلى الأربعاء: من 5:00 مساءً إلى 11:00 مساءً",
      "السبت: من 5:00 مساءً إلى 10:00 مساءً",
    ]);
    expect(describeSupportHours(DEFAULT_SUPPORT_HOURS, "en")).toEqual([
      "Sunday to Wednesday: 5:00 PM to 11:00 PM",
      "Saturday: 5:00 PM to 10:00 PM",
    ]);
  });
  it("تحدد داخل/خارج ساعات الرد بتوقيت الرياض", () => {
    // 2026-11-28 سبت؛ 2026-11-29 أحد؛ 2026-12-03 خميس (UTC+3)
    expect(isWithinSupportHours(DEFAULT_SUPPORT_HOURS, new Date("2026-11-28T18:30:00Z"))).toBe(true); // السبت 9:30 م
    expect(isWithinSupportHours(DEFAULT_SUPPORT_HOURS, new Date("2026-11-28T19:30:00Z"))).toBe(false); // السبت 10:30 م
    expect(isWithinSupportHours(DEFAULT_SUPPORT_HOURS, new Date("2026-11-29T19:30:00Z"))).toBe(true); // الأحد 10:30 م
    expect(isWithinSupportHours(DEFAULT_SUPPORT_HOURS, new Date("2026-11-29T13:59:00Z"))).toBe(false); // الأحد 4:59 م
    expect(isWithinSupportHours(DEFAULT_SUPPORT_HOURS, new Date("2026-12-03T16:00:00Z"))).toBe(false); // الخميس
  });
  it("السبت للاستفسارات فقط وليس للحجوزات", () => {
    expect(isNonBookingDay("2026-11-28")).toBe(true);
    expect(isNonBookingDay("2026-11-29")).toBe(false);
    expect(inquiryOnlyNote(DEFAULT_SUPPORT_HOURS, "ar")).toBe("يوم السبت مخصص لاستفسارات واتساب، وليس يومًا لحجوزات جلسات الرقية.");
    expect(validateScheduleConfig({ ...DEFAULT_SCHEDULE, workWeekdays: [0, 1, 6] }).join(" ")).toContain("السبت");
    expect(validateScheduleConfig(DEFAULT_SCHEDULE)).toEqual([]);
  });
});

describe("محتوى الخدمة", () => {
  it("النصوص كما زوّدها صاحب الخدمة، والسعر من الإعدادات", () => {
    expect(DEFAULT_CONTENT.aboutSheikh).toBe("الشيخ علاء المباركي لديه خبرة تزيد على 33 عامًا في مجال الرقية الشرعية، ويقدّم جلسات قراءة فردية وخاصة.");
    expect(DEFAULT_CONTENT.ruqyahMethod).toBe("تعتمد الرقية التي يقدمها الشيخ علاء المباركي على قراءة القرآن الكريم على المريض قراءةً فردية، وفق ما يلتزم به الشيخ في الرقية الشرعية فقط.");
    const ar = contentFor(DEFAULT_CONTENT, "ar", "150 ر.س");
    expect(ar.sessionInfo).toContain("رسوم الجلسة 150 ر.س، وتشمل قراءة فردية مدتها 10 دقائق.");
    expect(ar.sessionInfo).not.toContain("{price}");
    expect(ar.faq).not.toContain("{price}");
    const en = contentFor(DEFAULT_CONTENT, "en", "SAR 150");
    expect(en.sessionInfo).toContain("no group reading");
    expect(en.aboutSheikh).toContain("33 years");
  });
});

import { analyzeFacts, extractAmounts, extractDates, parsePdfDate, readPdfFacts, type PdfFacts } from "@/lib/payments/receipt-check";
import { isValidSaIban } from "@/lib/validation";
import { makePdf, pdfDate, riyadhStamp } from "./pdf";

describe("فحص إيصال التحويل (مبدئي)", () => {
  const IBAN = "SA2380000000123456789012"; // آيبان تجريبي صالح الصيغة (ليس حسابًا حقيقيًا)
  const created = new Date("2026-11-28T15:00:00Z"); // 6:00 م بتوقيت الرياض
  const now = new Date("2026-11-28T17:00:00Z");
  const exp = { iban: IBAN, accountNumber: "123000010006012345678", accountName: "حساب تجريبي للاختبار", amountHalalas: 45000, notBefore: created, deadline: new Date("2026-11-28T21:00:00Z"), now };
  const facts = (text: string, extra: Partial<PdfFacts> = {}): PdfFacts => ({ text, pages: 1, eofCount: 1, linearized: false, producer: "Bank App", creationDate: pdfDate(new Date("2026-11-28T16:30:00Z")), modDate: null, ...extra });
  const good = `Transfer receipt Beneficiary IBAN ${IBAN} Amount 450.00 SAR Date 2026-11-28 19:30 Reference 99887766554433`;

  it("إيصال مطابق: الحساب والمبلغ والتاريخ", () => {
    const a = analyzeFacts(facts(good), exp);
    expect(a.verdict).toBe("pass");
    expect(a.extracted.refs).toContain("99887766554433");
  });
  it("تحويل لحساب آخر ← غير مطابق", () => {
    const a = analyzeFacts(facts(good.replace(IBAN, "SA0000000000000000000000")), exp);
    expect(a.verdict).toBe("fail");
    expect(a.checks.find((c) => c.key === "account")?.status).toBe("fail");
  });
  it("الحساب مخفي جزئيًا وآخر 4 أرقام تطابق ← يحتاج مراجعة", () => {
    const a = analyzeFacts(facts(good.replace(IBAN, "SA23********9012")), exp);
    expect(a.checks.find((c) => c.key === "account")?.status).toBe("warn");
    expect(a.verdict).toBe("review");
  });
  it("مبلغ أقل ← غير مطابق، وتاريخ قبل الحجز ← إيصال قديم", () => {
    expect(analyzeFacts(facts(good.replace("450.00", "150.00")), exp).checks.find((c) => c.key === "amount")?.status).toBe("fail");
    const old = analyzeFacts(facts(good.replace("2026-11-28 19:30", "2026-10-02 19:30")), exp);
    expect(old.checks.find((c) => c.key === "date")?.status).toBe("fail");
    expect(old.verdict).toBe("fail");
  });
  it("مؤشرات التعديل: برنامج تحرير، تعديل بعد الإنشاء، تحديثات متراكمة", () => {
    const a = analyzeFacts(facts(good, { producer: "Adobe Photoshop 25", modDate: pdfDate(new Date("2026-11-28T16:50:00Z")), eofCount: 2 }), exp);
    expect(a.checks.map((c) => c.key)).toEqual(expect.arrayContaining(["editor", "modified", "increments"]));
    expect(a.verdict).toBe("review");
  });
  it("إيصال صورة بلا نص ← تعذّر الفحص الآلي", () => {
    expect(analyzeFacts(facts(""), exp).verdict).toBe("unreadable");
  });
  it("استخراج التواريخ والمبالغ والأرقام العربية", () => {
    expect(extractDates("التاريخ ٢٨/١١/٢٠٢٦ ٠٧:٣٠ م".replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)))[0].label).toBe("2026-11-28 19:30");
    expect(extractAmounts("Amount: 1,200.00 SAR fee 0.00")).toContain(1200);
    expect(extractAmounts("المبلغ 450 ريال")).toContain(450);
    expect(parsePdfDate("D:20261128193000+03'00'")?.toISOString()).toBe("2026-11-28T16:30:00.000Z");
  });
  it("يقرأ ملف PDF فعليًا ويرفض غير PDF", async () => {
    const pdf = makePdf(["Al Rajhi transfer", `IBAN ${IBAN}`, "Amount 450.00 SAR", `Date ${riyadhStamp(new Date("2026-11-28T16:31:00Z"))}`], { Producer: "Test Generator", CreationDate: pdfDate(new Date("2026-11-28T16:31:00Z")) });
    const f = await readPdfFacts(pdf);
    expect(f.text).toContain(IBAN);
    expect(f.producer).toBe("Test Generator");
    expect(analyzeFacts(f, exp).verdict).toBe("pass");
    await expect(readPdfFacts(Buffer.from("not a pdf"))).rejects.toThrow("PDF");
  });
  it("التحقق من الآيبان السعودي", () => {
    expect(isValidSaIban(IBAN)).toBe(true);
    expect(isValidSaIban("SA2480000000123456789012")).toBe(false);
    expect(isValidSaIban("GB2380000000123456789012")).toBe(false);
  });
});

import { detectReceiptFile } from "@/lib/payments/receipt-file";
import { routeForHost, siteConfig } from "@/lib/site";
import { signedReceiptPath, verifyReceiptSignature } from "@/lib/payments/receipt-link";
import { looksLikeRecovery } from "@/lib/auth/recovery";
import { PUBLIC_PAGES, urlFor, parseFaq } from "@/lib/seo";

describe("التحقق من ملف الإيصال", () => {
  const MB = 1048576;
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const pdf = Buffer.from("%PDF-1.4 test");
  it("يقبل الأنواع المسموحة حين يتطابق الامتداد والتوقيع والنوع المعلن", () => {
    expect(detectReceiptFile(jpg, "IMG_1.JPG", "image/jpeg", MB).mime).toBe("image/jpeg");
    expect(detectReceiptFile(pdf, "r.pdf", "", MB).mime).toBe("application/pdf");
  });
  it("يرفض SVG والملفات التنفيذية وعدم التطابق والحجم الزائد", () => {
    expect(() => detectReceiptFile(Buffer.from("<svg/>"), "a.svg", "image/svg+xml", MB)).toThrow();
    expect(() => detectReceiptFile(Buffer.from("MZ..."), "a.exe", "application/octet-stream", MB)).toThrow();
    expect(() => detectReceiptFile(pdf, "r.jpg", "image/jpeg", MB)).toThrow();
    expect(() => detectReceiptFile(jpg, "r.jpg", "application/pdf", MB)).toThrow();
    expect(() => detectReceiptFile(Buffer.alloc(MB + 1, 0xff), "r.jpg", "image/jpeg", MB)).toThrow("حجم");
  });
});

describe("فصل رابط العميل عن رابط المنسق", () => {
  const cfg = siteConfig({ PUBLIC_SITE_URL: "https://booking.example.org", COORDINATOR_SITE_URL: "https://coordinator.example.org" });
  it("لوحة المنسق لا تُفتح على نطاق العميل", () => {
    expect(routeForHost("booking.example.org", "/coordinator", "", cfg)).toEqual({ action: "notFound" });
    expect(routeForHost("booking.example.org", "/api/admin/receipts", "", cfg)).toEqual({ action: "notFound" });
    expect(routeForHost("booking.example.org", "/book", "", cfg)).toEqual({ action: "next", noindex: false });
    expect(routeForHost("booking.example.org", "/booking/status", "?ref=x", cfg)).toEqual({ action: "next", noindex: true });
  });
  it("نطاق المنسق: صفحاته فقط، وكلها noindex", () => {
    expect(routeForHost("coordinator.example.org", "/", "", cfg)).toEqual({ action: "redirect", to: "https://coordinator.example.org/coordinator" });
    expect(routeForHost("coordinator.example.org", "/coordinator/pending", "", cfg)).toEqual({ action: "next", noindex: true });
    expect(routeForHost("coordinator.example.org", "/book", "?lang=en", cfg)).toEqual({ action: "redirect", to: "https://booking.example.org/book?lang=en" });
  });
  it("نطاق واحد (بلا COORDINATOR_SITE_URL): اللوحة على /coordinator مع noindex", () => {
    const one = siteConfig({ PUBLIC_SITE_URL: "https://booking.example.org" });
    expect(one.split).toBe(false);
    expect(routeForHost("booking.example.org", "/coordinator", "", one)).toEqual({ action: "next", noindex: true });
  });
});

describe("روابط الإيصال الموقّعة", () => {
  process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64"); // مفتاح اختبار فقط
  const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
  it("صالحة لصاحبها ولمدة قصيرة فقط", () => {
    const now = Date.now();
    const u = new URL("https://x" + signedReceiptPath(id, "user-1", now));
    const e = u.searchParams.get("e"), s = u.searchParams.get("s");
    expect(verifyReceiptSignature(id, "user-1", e, s, now)).toBe(true);
    expect(verifyReceiptSignature(id, "user-2", e, s, now)).toBe(false);
    expect(verifyReceiptSignature(id, "user-1", e, s, now + 10 * 60_000)).toBe(false);
    expect(verifyReceiptSignature(id, "user-1", e, "0".repeat(64), now)).toBe(false);
  });
});

describe("محركات البحث", () => {
  it("روابط العربية والإنجليزية والصفحات العامة فقط", () => {
    expect(urlFor("/book", "ar", "https://b.example")).toBe("https://b.example/book");
    expect(urlFor("/", "en", "https://b.example")).toBe("https://b.example/?lang=en");
    expect(PUBLIC_PAGES.some((p) => p.includes("coordinator") || p.includes("booking/"))).toBe(false);
    expect(parseFaq("## س1\nج1\n## س2\nج2")).toEqual([{ q: "س1", a: "ج1" }, { q: "س2", a: "ج2" }]);
  });
  it("تمييز رمز الاستعادة عن رمز التطبيق", () => {
    expect(looksLikeRecovery("abcde-fghjk")).toBe(true);
    expect(looksLikeRecovery("123456")).toBe(false);
  });
});
