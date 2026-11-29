import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth/api";
import { audit } from "@/lib/audit";
import { coordinatorUrl } from "@/lib/env";
import { ReceiptFileError, ReceiptInputError, ReceiptTypeError, submitReceipt } from "@/lib/payments/receipts";

export const dynamic = "force-dynamic";

/** المنسق يرفع إيصالًا وصله عبر واتساب (مع اسم المحوّل وتاريخ الحوالة) ليُراجَع بالطريقة نفسها. */
export async function POST(req: Request) {
  const u = await apiUser("payments.view");
  if (u instanceof NextResponse) return u;
  // حماية إضافية من الطلبات عبر المواقع (إلى جانب ملف الجلسة SameSite=Strict)
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== new URL(coordinatorUrl()).host && origin !== new URL(req.url).origin) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const fd = await req.formData().catch(() => null);
  const id = String(fd?.get("bookingId") ?? "");
  const backTo = String(fd?.get("back") ?? "") === "booking" ? `/coordinator/bookings/${id}` : "/coordinator/pending";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const go = (code: string) => NextResponse.redirect(`${coordinatorUrl()}${backTo}?receipt=${code}#b-${id}`, 303);
  const file = fd?.get("file");
  if (!(file instanceof File) || file.size === 0) return go("empty");
  try {
    const r = await submitReceipt({
      bookingId: id, file: Buffer.from(await file.arrayBuffer()), filename: file.name, declaredMime: file.type, by: "coordinator", userId: u.id,
      payerName: String(fd?.get("payerName") ?? ""), transferDate: String(fd?.get("transferDate") ?? ""), acknowledged: false,
    });
    await audit(u, "receipt.upload", id, { verdict: r.analysis?.verdict ?? "duplicate" });
    return go(r.duplicateUpload ? "dup" : "ok");
  } catch (e) {
    if (e instanceof ReceiptInputError || e instanceof ReceiptTypeError) return go(e.code);
    if (e instanceof ReceiptFileError) return go("read");
    throw e;
  }
}
