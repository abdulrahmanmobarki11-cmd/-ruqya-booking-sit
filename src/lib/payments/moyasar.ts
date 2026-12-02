import "server-only";
import crypto from "node:crypto";
import { appUrl, isProduction } from "@/lib/env";
import { PaymentConfigError, type PaymentProvider, type ProviderPaymentState } from "./types";

/**
 * محوّل Moyasar (بوابة دفع سعودية).
 *
 * ⚠️ تنبيه: كُتب هذا المحوّل دون إمكانية الوصول إلى وثائق Moyasar الحالية من بيئة التطوير (الشبكة كانت محجوبة).
 * أسماء المسارات والحقول أدناه مبنية على المعرفة السابقة بواجهة Moyasar (Invoices API + Webhooks + Refunds)
 * ويجب مطابقتها مع الوثائق الرسمية واختبارها بمفاتيح الاختبار قبل التشغيل الفعلي.
 * لذلك يرفض العمل في الإنتاج ما لم يُضبط MOYASAR_INTEGRATION_VERIFIED=true بعد التحقق.
 *
 * مبدأ الأمان المستقل عن تفاصيل الوثائق: لا يُعتمد على محتوى الإشعار نفسه؛ بل يُستعلم دائمًا عن الفاتورة
 * من واجهة المزوّد بالمفتاح السري (fetchStatus)، ويُطابَق المبلغ والعملة ورقم الحجز قبل التأكيد.
 */
function cfg() {
  const key = process.env.MOYASAR_SECRET_KEY;
  const base = (process.env.MOYASAR_API_BASE || "https://api.moyasar.com/v1").replace(/\/$/, "");
  if (!key) throw new PaymentConfigError("MOYASAR_SECRET_KEY غير مضبوط");
  if (isProduction && process.env.MOYASAR_INTEGRATION_VERIFIED !== "true") {
    throw new PaymentConfigError("تكامل Moyasar لم يُعلَّم كمتحقق منه (MOYASAR_INTEGRATION_VERIFIED). راجع README قبل التشغيل.");
  }
  return { key, base };
}

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const { key, base } = cfg();
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      Authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  if (!res.ok) {
    // لا نسجّل جسم الطلب (قد يحوي بيانات) — فقط رمز الحالة ورسالة مختصرة.
    let msg = `HTTP ${res.status}`;
    try { const j = JSON.parse(text); msg += `: ${j.message ?? j.type ?? ""}`; } catch { /* ignore */ }
    throw new Error(`Moyasar: ${msg}`);
  }
  return JSON.parse(text) as T;
}

interface MoyasarPayment { id: string; status: string; amount: number; refunded?: number; currency?: string; source?: { type?: string; company?: string } }
interface MoyasarInvoice {
  id: string; status: string; amount: number; currency: string; url: string;
  metadata?: Record<string, string> | null; payments?: MoyasarPayment[];
}

function mapInvoice(inv: MoyasarInvoice): ProviderPaymentState {
  const payments = inv.payments ?? [];
  const paid = payments.find((p) => ["paid", "captured", "refunded"].includes(p.status));
  const refunded = paid?.refunded ?? 0;
  let status: ProviderPaymentState["status"] = "pending";
  if (paid) status = refunded >= paid.amount ? "refunded" : refunded > 0 ? "partially_refunded" : "paid";
  else if (["failed", "canceled", "cancelled", "expired", "voided"].includes(inv.status)) status = "failed";
  else if (inv.status === "paid") status = "paid";
  return {
    status, amountHalalas: inv.amount, currency: inv.currency?.toUpperCase() ?? "SAR", refundedHalalas: refunded,
    providerPaymentId: paid?.id ?? null, method: paid?.source?.company ?? paid?.source?.type ?? null,
    rawStatus: inv.status, bookingId: inv.metadata?.booking_id ?? null,
  };
}

export const moyasarProvider: PaymentProvider = {
  id: "moyasar",
  label: "Moyasar",
  supportsPartialRefund: true,

  async createCheckout(input) {
    const inv = await call<MoyasarInvoice>("POST", "/invoices", {
      amount: input.amountHalalas,
      currency: input.currency,
      description: input.description,
      callback_url: `${appUrl()}/api/payments/webhook/moyasar`,
      success_url: input.returnUrl,
      back_url: input.returnUrl,
      expired_at: input.expiresAt.toISOString(),
      metadata: { booking_id: input.bookingId, reference: input.reference },
    });
    return { providerRef: inv.id, checkoutUrl: inv.url };
  },

  async fetchStatus(providerRef) {
    return mapInvoice(await call<MoyasarInvoice>("GET", `/invoices/${encodeURIComponent(providerRef)}`));
  },

  async verifyWebhook({ rawBody }) {
    const secret = process.env.MOYASAR_WEBHOOK_SECRET ?? "";
    let body: { id?: string; type?: string; secret_token?: string; data?: { invoice_id?: string; id?: string } } = {};
    try { body = JSON.parse(rawBody); } catch { /* ignore */ }
    const token = body.secret_token ?? "";
    const authentic = Boolean(secret) && token.length === secret.length &&
      crypto.timingSafeEqual(Buffer.from(token), Buffer.from(secret));
    return { authentic, eventId: body.id ?? null, eventType: body.type ?? null, providerRef: body.data?.invoice_id ?? null };
  },

  async refund({ providerPaymentId, amountHalalas }) {
    if (!providerPaymentId) return { status: "failed", providerRefundId: null, error: "لا يوجد رقم عملية دفع لدى المزوّد" };
    try {
      const p = await call<MoyasarPayment>("POST", `/payments/${encodeURIComponent(providerPaymentId)}/refund`, { amount: amountHalalas });
      return { status: p.status === "refunded" || (p.refunded ?? 0) > 0 ? "succeeded" : "pending", providerRefundId: p.id, error: null };
    } catch (e) {
      return { status: "failed", providerRefundId: null, error: (e as Error).message };
    }
  },
};
