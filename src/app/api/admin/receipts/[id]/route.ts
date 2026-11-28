import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth/api";
import { audit } from "@/lib/audit";
import { readReceiptFile } from "@/lib/payments/receipts";

export const dynamic = "force-dynamic";

/** عرض إيصال التحويل للمنسق (يُفك تشفيره عند الطلب، ويُسجَّل الاطلاع). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const u = await apiUser("payments.view");
  if (u instanceof NextResponse) return u;
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const data = await readReceiptFile(id).catch(() => null);
  if (!data) return NextResponse.json({ error: "not found" }, { status: 404 });
  await audit(u, "receipt.view", id);
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": "application/pdf", "Cache-Control": "private, no-store", "Content-Disposition": `inline; filename="receipt-${id.slice(0, 8)}.pdf"`,
      "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox",
    },
  });
}
