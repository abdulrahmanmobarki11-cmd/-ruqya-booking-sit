/**
 * التحقق من ملف الإيصال على الخادم: الامتداد + نوع MIME المعلن + توقيع الملف الفعلي (البايتات الأولى).
 * المسموح: JPG/JPEG وPNG وWEBP وPDF فقط. يُرفض SVG والملفات التنفيذية وغير المعروفة.
 * HEIC غير مقبول: لا تعرضه أغلب المتصفحات للمنسق، وتحوّل أجهزة آيفون الصور إلى JPEG تلقائيًا عند الرفع من المتصفح.
 */
export type ReceiptMime = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";

const TYPES: { mime: ReceiptMime; exts: string[]; test: (b: Buffer) => boolean }[] = [
  { mime: "image/jpeg", exts: ["jpg", "jpeg"], test: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/png", exts: ["png"], test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: "image/webp", exts: ["webp"], test: (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP" },
  { mime: "application/pdf", exts: ["pdf"], test: (b) => b.subarray(0, 5).toString("latin1") === "%PDF-" },
];
/** أنواع MIME عامة يرسلها بعض المتصفحات عند الجهل بالنوع؛ نعتمد حينها على التوقيع والامتداد. */
const GENERIC = new Set(["", "application/octet-stream", "binary/octet-stream"]);

export class ReceiptTypeError extends Error {
  constructor(public code: "type" | "size" | "empty", message: string) { super(message); }
}

export const RECEIPT_ACCEPT = ".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf";

export function detectReceiptFile(buf: Buffer, filename: string, declaredMime: string, maxBytes: number): { mime: ReceiptMime; ext: string } {
  if (!buf.length) throw new ReceiptTypeError("empty", "الملف فارغ");
  if (buf.length > maxBytes) throw new ReceiptTypeError("size", `حجم الملف يتجاوز ${Math.round(maxBytes / 1048576)} ميجابايت`);
  const ext = (/\.([a-z0-9]+)$/i.exec(filename.trim())?.[1] ?? "").toLowerCase();
  const byExt = TYPES.find((t) => t.exts.includes(ext));
  const bySig = TYPES.find((t) => t.test(buf));
  const declared = declaredMime.toLowerCase().split(";")[0].trim();
  if (!byExt || !bySig || byExt.mime !== bySig.mime) throw new ReceiptTypeError("type", "يُقبل JPG أو PNG أو WEBP أو PDF فقط");
  if (!GENERIC.has(declared) && declared !== bySig.mime && !(declared === "image/jpg" && bySig.mime === "image/jpeg")) {
    throw new ReceiptTypeError("type", "نوع الملف لا يطابق محتواه");
  }
  return { mime: bySig.mime, ext };
}
