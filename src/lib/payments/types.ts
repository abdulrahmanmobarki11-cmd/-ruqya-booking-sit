/** واجهة مستقلة لمزوّدي الدفع — يمكن إضافة مزوّد جديد بتنفيذ هذه الواجهة فقط. */
export type ProviderStatus = "pending" | "paid" | "failed" | "refunded" | "partially_refunded";

export interface ProviderPaymentState {
  status: ProviderStatus;
  amountHalalas: number;
  currency: string;
  refundedHalalas: number;
  providerPaymentId: string | null;
  /** نوع الوسيلة فقط (mada / visa / applepay …) — لا أرقام بطاقات */
  method: string | null;
  rawStatus: string;
  bookingId: string | null;
}

export interface CheckoutInput {
  bookingId: string;
  reference: string;
  amountHalalas: number;
  currency: "SAR";
  description: string;
  /** صفحة يعود إليها العميل — لا تُعدّ دليلًا على الدفع */
  returnUrl: string;
  expiresAt: Date;
}

export interface WebhookInput { headers: Headers; rawBody: string }
export interface WebhookResult {
  authentic: boolean;
  eventId: string | null;
  eventType: string | null;
  providerRef: string | null;
}

export interface RefundResult { status: "succeeded" | "pending" | "failed"; providerRefundId: string | null; error: string | null }

export interface PaymentProvider {
  readonly id: string;
  readonly label: string;
  readonly supportsPartialRefund: boolean;
  createCheckout(input: CheckoutInput): Promise<{ providerRef: string; checkoutUrl: string }>;
  /** المصدر الموثوق لحالة الدفع: استعلام مباشر من واجهة المزوّد الرسمية بالمفتاح السري */
  fetchStatus(providerRef: string): Promise<ProviderPaymentState>;
  /** التحقق من أصالة الإشعار. حتى الإشعار الأصيل يُتبع باستعلام fetchStatus قبل أي تغيير. */
  verifyWebhook(input: WebhookInput): Promise<WebhookResult>;
  refund(input: { providerRef: string; providerPaymentId: string | null; amountHalalas: number }): Promise<RefundResult>;
}

export class PaymentConfigError extends Error {}
