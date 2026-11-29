import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth/api";
import { audit } from "@/lib/audit";
import { verifyReceiptSignature } from "@/lib/payments/receipt-link";
import { readReceiptFile } from "@/lib/payments/receipts";

export const dynamic = "force-dynamic";

/**
 * عرض إيصال التحويل للمنسق: يتطلب جلسة منسق مصرّح له + رابطًا موقّعًا صالحًا 5 دقائق ومربوطًا بحسابه.
 * يُفك التشفير عند الطلب، ويُسجَّل من فتح الإيصال ومتى.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const u = await apiUser("payments.view");
  if (u instanceof NextResponse) return u;
  const { id } = await ctx.params;
  const sp = new URL(req.url).searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id) || !verifyReceiptSignature(id, u.id, sp.get("e"), sp.get("s"))) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const file = await readReceiptFile(id).catch(() => null);
  if (!file) return NextResponse.json({ error: "not found" }, { status: 404 });
  await audit(u, "receipt.view", id);
  const ext = file.mime === "application/pdf" ? "pdf" : file.mime.split("/")[1];
  return new NextResponse(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.mime, "Cache-Control": "private, no-store", "Content-Disposition": `inline; filename="receipt-${id.slice(0, 8)}.${ext}"`,
      "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
      "X-Robots-Tag": "noindex, nofollow", "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
