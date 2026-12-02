import "server-only";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const MAX_BYTES = 3 * 1024 * 1024;
const SIGS: { mime: string; test: (b: Buffer) => boolean }[] = [
  { mime: "image/png", test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: "image/jpeg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/webp", test: (b) => b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP" },
];

export function uploadsDir() { return path.resolve(/*turbopackIgnore: true*/ process.env.UPLOADS_DIR || "./storage/uploads"); }

/** يحفظ صورة مرفقة بعد التحقق من نوعها الفعلي وحجمها، باسم عشوائي خارج المجلد العام. */
export async function saveImageUpload(file: File): Promise<{ path: string; mime: string }> {
  if (file.size === 0) throw new Error("الملف فارغ");
  if (file.size > MAX_BYTES) throw new Error("حجم الصورة يتجاوز 3 ميجابايت");
  const buf = Buffer.from(await file.arrayBuffer());
  const sig = SIGS.find((s) => s.test(buf));
  if (!sig) throw new Error("يُقبل PNG أو JPEG أو WEBP فقط");
  const dir = uploadsDir();
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const p = path.join(dir, `${crypto.randomBytes(16).toString("hex")}.bin`);
  await fs.writeFile(p, buf, { mode: 0o600 });
  return { path: p, mime: sig.mime };
}
