import { NextResponse } from "next/server";
import { getBookingForCustomer } from "@/lib/booking/service";
import { appUrl } from "@/lib/env";
import { markTransferred, ReceiptFileError, ReceiptInputError, ReceiptTypeError, submitReceipt } from "@/lib/payments/receipts";
import { rateLimit } from "@/lib/ratelimit";
import { clientIpFrom } from "@/lib/request";

export const dynamic = "force-dynamic";

/**
 * صفحة طلب العميل (رابط سري برقم الحجز ورمز وصول غير قابل للتخمين):
 * - action=transferred: «حوّلت المبلغ» ← بانتظار رفع الإيصال.
 * - action=upload: إرفاق الإيصال (اسم المحوّل + تاريخ الحوالة + الملف + الإقرار، كلها مطلوبة).
 * لا يتأكد الحجز هنا أبدًا: يبقى بانتظار مراجعة المنسق. لا يُسجَّل محتوى الإيصال.
 */
export async function POST(req: Request) {
  const back = (ref: string, t: string, code: string) =>
    NextResponse.redirect(`${appUrl()}/booking/status?ref=${encodeURIComponent(ref)}&t=${encodeURIComponent(t)}&receipt=${code}#receipt`, 303);
  let fd: FormData;
  try { fd = await req.formData(); } catch { return NextResponse.json({ error: "invalid" }, { status: 400 }); }
  const ref = String(fd.get("ref") ?? ""), t = String(fd.get("t") ?? "");
  const b = ref && t ? await getBookingForCustomer(ref, t) : null;
  if (!b) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await rateLimit(`receipt:${clientIpFrom(req.headers)}`, 15, 3600))) return back(ref, t, "limit");

  if (fd.get("action") === "transferred") {
    try { await markTransferred(b.id); } catch { return back(ref, t, "error"); }
    return back(ref, t, "step");
  }

  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return back(ref, t, "empty");
  try {
    const r = await submitReceipt({
      bookingId: b.id, file: Buffer.from(await file.arrayBuffer()), filename: file.name, declaredMime: file.type, by: "customer",
      payerName: String(fd.get("payerName") ?? ""), transferDate: String(fd.get("transferDate") ?? ""), acknowledged: fd.get("ack") === "1",
    });
    return back(ref, t, r.duplicateUpload ? "dup" : "ok");
  } catch (e) {
    if (e instanceof ReceiptInputError || e instanceof ReceiptTypeError) return back(ref, t, e.code);
    if (e instanceof ReceiptFileError) return back(ref, t, "read");
    console.error("receipt upload failed"); // بلا تفاصيل الملف أو محتواه
    return back(ref, t, "error");
  }
}
