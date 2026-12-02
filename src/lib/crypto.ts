import "server-only";
import crypto from "node:crypto";

export function sha256(s: string) { return crypto.createHash("sha256").update(s).digest("hex"); }
export function randomToken(bytes = 32) { return crypto.randomBytes(bytes).toString("base64url"); }

const REF_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ"; // بلا 0/O/1/I/L/U لتجنّب الالتباس
/** رقم حجز عشوائي لا يكشف أي بيانات (لا تسلسل ولا تاريخ ولا اسم). */
export function bookingReference(): string {
  const bytes = crypto.randomBytes(8);
  let out = "";
  for (const b of bytes) out += REF_ALPHABET[b % REF_ALPHABET.length];
  return `RQ-${out.slice(0, 4)}-${out.slice(4)}`;
}

/** بصمة ثابتة (HMAC) للبحث عن قيمة مشفّرة دون فك تشفيرها. */
export function blindIndex(value: string): string {
  return crypto.createHmac("sha256", encKey()).update(`nid:${value}`).digest("hex");
}

export function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a), bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

function encKey(): Buffer {
  const raw = process.env.APP_ENCRYPTION_KEY;
  if (!raw) throw new Error("APP_ENCRYPTION_KEY غير مضبوط");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("APP_ENCRYPTION_KEY يجب أن يكون 32 بايت بصيغة base64");
  return key;
}
/** تشفير AES-256-GCM لقيم حساسة صغيرة (مثل أسرار TOTP). */
export function encrypt(plain: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", encKey(), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${data.toString("base64url")}`;
}
export function decrypt(token: string): string {
  const [v, iv, tag, data] = token.split(".");
  if (v !== "v1") throw new Error("صيغة تشفير غير معروفة");
  const d = crypto.createDecipheriv("aes-256-gcm", encKey(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
}

/** تشفير ملف كامل (مثل إيصال تحويل) قبل حفظه على القرص: iv(12) + tag(16) + data. */
export function encryptBuffer(plain: Buffer): Buffer {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", encKey(), iv);
  const data = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]);
}
export function decryptBuffer(blob: Buffer): Buffer {
  const d = crypto.createDecipheriv("aes-256-gcm", encKey(), blob.subarray(0, 12));
  d.setAuthTag(blob.subarray(12, 28));
  return Buffer.concat([d.update(blob.subarray(28)), d.final()]);
}
export function sha256Buffer(b: Buffer) { return crypto.createHash("sha256").update(b).digest("hex"); }

/** بصمة مفتاحية (HMAC) لغرض محدد — لمقارنة قيم حساسة دون تخزينها. */
export function keyedHash(purpose: string, value: string): string {
  return crypto.createHmac("sha256", encKey()).update(`${purpose}:${value}`).digest("hex");
}
