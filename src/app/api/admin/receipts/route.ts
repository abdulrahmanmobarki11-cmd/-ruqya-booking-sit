import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth/api";
import { audit } from "@/lib/audit";
import { appUrl } from "@/lib/env";
import { ReceiptFileError, submitReceipt } from "@/lib/payments/receipts";

export const dynamic = "force-dynamic";

/** المنسق يرفع إيصالًا وصله عبر واتساب ليُفحص بالطريقة نفسها. */
export async function POST(req: Request) {
  const u = await apiUser("payments.view");
  if (u instanceof NextResponse) return u;
  const fd = await req.formData().catch(() => null);
  const id = String(fd?.get("bookingId") ?? "");
  const backTo = String(fd?.get("back") ?? "") === "booking" ? `/coordinator/bookings/${id}` : "/coordinator/pending";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const go = (code: string) => NextResponse.redirect(`${appUrl()}${backTo}?receipt=${code}#b-${id}`, 303);
  const file = fd?.get("file");
  if (!(file instanceof File) || file.size === 0) return go("empty");
  try {
    const r = await submitReceipt({ bookingId: id, file: Buffer.from(await file.arrayBuffer()), by: "coordinator", userId: u.id });
    await audit(u, "receipt.upload", id, { verdict: r.analysis?.verdict ?? "duplicate" });
    return go(r.duplicateUpload ? "dup" : "ok");
  } catch (e) {
    if (e instanceof ReceiptFileError) return go(/PDF فقط/.test(e.message) ? "type" : /ليس بانتظار/.test(e.message) ? "closed" : /عدد/.test(e.message) ? "many" : "read");
    throw e;
  }
}
