import { describe, expect, it } from "vitest";
import { base32Encode, totpAt, verifyTotp } from "@/lib/auth/totp";
import { hashPassword, passwordProblems, verifyPassword } from "@/lib/auth/password";
import { csvCell, normalizePhone } from "@/lib/validation";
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
  it("حماية CSV من حقن الصيغ", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
  });
  it("القوالب", () => {
    expect(renderTemplate("رقم {reference} {unknown}", { reference: "RQ-1" })).toBe("رقم RQ-1 {unknown}");
  });
});

describe("الصلاحيات", () => {
  it("المنسق لا يملك الاسترداد ولا الأمان افتراضيًا", () => {
    const c = permissionsFor("coordinator");
    expect(c.has("refunds.execute")).toBe(false);
    expect(c.has("security.manage")).toBe(false);
    expect(c.has("bookings.manage")).toBe(true);
    expect(permissionsFor("coordinator", ["refunds.execute"]).has("refunds.execute")).toBe(true);
    expect(permissionsFor("coordinator", ["not.real"]).has("not.real" as never)).toBe(false);
  });
  it("المشاهد لا يرى الحجوزات الفردية", () => {
    expect(permissionsFor("viewer").has("bookings.view")).toBe(false);
  });
});
