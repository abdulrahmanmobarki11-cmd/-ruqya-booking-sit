import "server-only";
import crypto from "node:crypto";
import { db } from "@/lib/db";
import { appUrl } from "@/lib/env";
import type { PaymentProvider, ProviderPaymentState } from "./types";

/**
 * مزوّد دفع تجريبي للتطوير والاختبار فقط.
 * يحاكي بوابة دفع: صفحة دفع مستضافة، وإشعار webhook موقّع بـ HMAC، واستعلام حالة، واسترداد.
 * لا يقبل ولا يعالج أي بيانات بطاقة.
 */
export function mockSecret() {
  return process.env.MOCK_WEBHOOK_SECRET || "dev-only-mock-secret";
}
export function signMock(body: string) {
  return crypto.createHmac("sha256", mockSecret()).update(body).digest("hex");
}

export const mockProvider: PaymentProvider = {
  id: "mock",
  label: "مزوّد تجريبي (محاكاة)",
  supportsPartialRefund: true,

  async createCheckout(input) {
    const id = `mock_inv_${crypto.randomBytes(9).toString("base64url")}`;
    await db.insertInto("mock_provider_invoices").values({
      id, amount_halalas: input.amountHalalas, status: "initiated",
      metadata: JSON.stringify({ booking_id: input.bookingId, reference: input.reference, return_url: input.returnUrl }),
    }).execute();
    return { providerRef: id, checkoutUrl: `${appUrl()}/pay/mock/${id}` };
  },

  async fetchStatus(providerRef) {
    const inv = await db.selectFrom("mock_provider_invoices").selectAll().where("id", "=", providerRef).executeTakeFirst();
    if (!inv) throw new Error("فاتورة غير موجودة لدى المزوّد التجريبي");
    const meta = inv.metadata as { booking_id?: string };
    const status: ProviderPaymentState["status"] = inv.status === "initiated" ? "pending" : inv.status;
    return {
      status, amountHalalas: inv.amount_halalas, currency: "SAR", refundedHalalas: inv.refunded_halalas,
      providerPaymentId: inv.status === "initiated" ? null : `mock_pay_${inv.id.slice(9)}`,
      method: inv.status === "initiated" ? null : "mock", rawStatus: inv.status, bookingId: meta.booking_id ?? null,
    };
  },

  async verifyWebhook({ headers, rawBody }) {
    const sig = headers.get("x-mock-signature") ?? "";
    const expected = signMock(rawBody);
    const authentic = sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
    let body: { id?: string; type?: string; invoice_id?: string } = {};
    try { body = JSON.parse(rawBody); } catch { /* ignore */ }
    return { authentic, eventId: body.id ?? null, eventType: body.type ?? null, providerRef: body.invoice_id ?? null };
  },

  async refund({ providerRef, amountHalalas }) {
    const inv = await db.selectFrom("mock_provider_invoices").selectAll().where("id", "=", providerRef).executeTakeFirst();
    if (!inv || (inv.status !== "paid" && inv.status !== "partially_refunded")) {
      return { status: "failed", providerRefundId: null, error: "العملية غير قابلة للاسترداد" };
    }
    const refunded = inv.refunded_halalas + amountHalalas;
    if (refunded > inv.amount_halalas) return { status: "failed", providerRefundId: null, error: "المبلغ يتجاوز المدفوع" };
    await db.updateTable("mock_provider_invoices")
      .set({ refunded_halalas: refunded, status: refunded === inv.amount_halalas ? "refunded" : "partially_refunded" })
      .where("id", "=", providerRef).execute();
    return { status: "succeeded", providerRefundId: `mock_ref_${crypto.randomBytes(6).toString("hex")}`, error: null };
  },
};
