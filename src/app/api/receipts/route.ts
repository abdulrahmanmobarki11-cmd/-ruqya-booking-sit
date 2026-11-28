import { NextResponse } from "next/server";
import { getBookingForCustomer } from "@/lib/booking/service";
import { appUrl } from "@/lib/env";
import { ReceiptFileError, submitReceipt } from "@/lib/payments/receipts";
import { rateLimit } from "@/lib/ratelimit";
import { clientIpFrom } from "@/lib/request";

export const dynamic = "force-dynamic";

/**
 * العميل يرفع إيصال التحويل (PDF) من صفحة طلبه. يُفحص فحصًا مبدئيًا ويُعرض على المنسق،
 * ولا يتأكد الحجز إلا بزر «تم الدفع» من المنسق.
 */
export async function POST(req: Request) {
  const back = (ref: string, t: string, code: string) =>
    NextResponse.redirect(`${appUrl()}/booking/status?ref=${encodeURIComponent(ref)}&t=${encodeURIComponent(t)}&receipt=${code}#receipt`, 303);
  let fd: FormData;
  try { fd = await req.formData(); } catch { return NextResponse.json({ error: "invalid" }, { status: 400 }); }
  const ref = String(fd.get("ref") ?? ""), t = String(fd.get("t") ?? "");
  const b = ref && t ? await getBookingForCustomer(ref, t) : null;
  if (!b) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await rateLimit(`receipt:${clientIpFrom(req.headers)}`, 10, 3600))) return back(ref, t, "limit");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return back(ref, t, "empty");
  if (file.size > 5 * 1024 * 1024) return back(ref, t, "size");
  try {
    const r = await submitReceipt({ bookingId: b.id, file: Buffer.from(await file.arrayBuffer()), by: "customer" });
    return back(ref, t, r.duplicateUpload ? "dup" : "ok");
  } catch (e) {
    if (e instanceof ReceiptFileError) return back(ref, t, /PDF فقط/.test(e.message) ? "type" : /عدد/.test(e.message) ? "many" : /ليس بانتظار/.test(e.message) ? "closed" : "read");
    console.error("receipt upload:", (e as Error).message);
    return back(ref, t, "error");
  }
}
