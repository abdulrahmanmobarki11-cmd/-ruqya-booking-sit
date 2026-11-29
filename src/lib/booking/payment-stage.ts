import type { BookingStatus, PaymentStage } from "@/lib/db/schema";

/**
 * مراحل الدفع بالتحويل البنكي كما يراها العميل والمنسق.
 * رفع الإيصال لا يؤكد الدفع أبدًا: التأكيد بقرار المنسق وحده بعد التحقق من وصول المبلغ.
 */
export type CustomerStage = PaymentStage | "confirmed" | "cancelled" | "other";

export function stageOf(b: { status: BookingStatus; payment_stage: PaymentStage | null }): CustomerStage {
  if (b.status === "confirmed" || b.status === "completed") return "confirmed";
  if (b.status === "cancelled") return "cancelled";
  if (b.status === "pending_payment") return b.payment_stage ?? "awaiting_transfer";
  return "other";
}

export const STAGE_LABEL: Record<CustomerStage, [string, string]> = {
  awaiting_transfer: ["بانتظار التحويل", "Awaiting transfer"],
  awaiting_receipt: ["بانتظار رفع الإيصال", "Awaiting receipt upload"],
  receipt_submitted: ["الإيصال مرفوع — بانتظار مراجعة المنسق", "Receipt uploaded — awaiting coordinator review"],
  receipt_rejected: ["الإيصال غير واضح — مطلوب إعادة الرفع", "Receipt unclear — please upload again"],
  confirmed: ["الدفع مؤكد", "Payment confirmed"],
  cancelled: ["أُلغي الحجز", "Booking cancelled"],
  other: ["—", "—"],
};
export const stageLabel = (s: CustomerStage, lang: "ar" | "en") => STAGE_LABEL[s][lang === "en" ? 1 : 0];

/** أسباب رفض الإيصال (يختار المنسق أحدها). */
export const REJECT_REASONS: Record<string, [string, string]> = {
  name_missing: ["اسم المحوّل غير ظاهر", "The sender's name is not visible"],
  date_missing: ["تاريخ الحوالة غير ظاهر", "The transfer date is not visible"],
  unclear: ["الإيصال غير واضح أو مقصوص", "The receipt is unclear or cropped"],
  amount_mismatch: ["المبلغ غير مطابق", "The amount does not match"],
  unverifiable: ["تعذر التحقق من التحويل", "We could not verify the transfer"],
  other: ["سبب آخر", "Other reason"],
};
export const isRejectReason = (k: string) => Object.prototype.hasOwnProperty.call(REJECT_REASONS, k);
