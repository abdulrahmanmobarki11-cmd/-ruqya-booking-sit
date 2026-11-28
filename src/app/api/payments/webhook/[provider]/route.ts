import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getProvider } from "@/lib/payments";
import { syncPayment } from "@/lib/payments/sync";
import { rateLimit } from "@/lib/ratelimit";
import { clientIpFrom } from "@/lib/request";

export const dynamic = "force-dynamic";

/**
 * مستقبل إشعارات مزوّد الدفع.
 * 1) التحقق من أصالة الإشعار (سر مشترك/توقيع).  2) تسجيل الإشعار دون أي بيانات بطاقة.
 * 3) تجاهل التكرار.  4) استعلام الحالة من واجهة المزوّد الرسمية ثم تطبيقها (syncPayment).
 */
export async function POST(req: Request, ctx: { params: Promise<{ provider: string }> }) {
  const { provider: providerId } = await ctx.params;
  if (!(await rateLimit(`webhook:${clientIpFrom(req.headers)}`, 300, 60))) return new NextResponse(null, { status: 429 });
  let provider;
  try { provider = getProvider(providerId); } catch { return new NextResponse(null, { status: 404 }); }
  if ((process.env.PAYMENT_PROVIDER ?? "mock") !== providerId && providerId !== "mock") return new NextResponse(null, { status: 404 });

  const rawBody = await req.text();
  if (rawBody.length > 100_000) return new NextResponse(null, { status: 413 });
  const v = await provider.verifyWebhook({ headers: req.headers, rawBody });

  if (v.eventId && v.authentic) {
    const seen = await db.selectFrom("payment_events").select("id").where("provider", "=", providerId).where("event_id", "=", v.eventId).executeTakeFirst();
    if (seen) return NextResponse.json({ ok: true, duplicate: true });
  }
  const logRow = await db.insertInto("payment_events").values({
    provider: providerId, event_id: v.authentic ? v.eventId : null, event_type: v.eventType?.slice(0, 60) ?? null,
    provider_ref: v.providerRef?.slice(0, 100) ?? null, authentic: v.authentic, outcome: v.authentic ? "received" : "rejected_signature",
  }).onConflict((oc) => oc.columns(["provider", "event_id"]).doNothing()).returning("id").executeTakeFirst();

  if (!v.authentic) return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  if (!logRow) return NextResponse.json({ ok: true, duplicate: true });
  if (!v.providerRef) return NextResponse.json({ ok: true, ignored: true });

  try {
    const outcome = await syncPayment(providerId, v.providerRef, "webhook");
    await db.updateTable("payment_events").set({ outcome }).where("id", "=", logRow.id).execute();
    return NextResponse.json({ ok: true });
  } catch (e) {
    await db.updateTable("payment_events").set({ outcome: "sync_error" }).where("id", "=", logRow.id).execute();
    console.error("webhook sync error:", (e as Error).message);
    // 500 ليعيد المزوّد المحاولة لاحقًا
    return NextResponse.json({ error: "temporary failure" }, { status: 500 });
  }
}
