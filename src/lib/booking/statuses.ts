import type { BookingStatus, PaymentStatus } from "@/lib/db/schema";

export const BOOKING_STATUS_AR: Record<BookingStatus, string> = {
  pending_payment: "بانتظار الدفع",
  confirmed: "مؤكد",
  reschedule_requested: "طلب تأجيل",
  refund_requested: "طلب استرداد",
  cancelled: "أُلغي",
  no_show: "لم يحضر",
  completed: "مكتمل",
};
export const PAYMENT_STATUS_AR: Record<PaymentStatus, string> = {
  pending: "بانتظار الدفع",
  paid: "مدفوع",
  failed: "فشل",
  refunded: "مسترد كليًا",
  partially_refunded: "مسترد جزئيًا",
  refund_pending: "قيد الاسترداد",
};

/** الحالات التي تشغل الموعد (مطابقة لشرط قيد bookings_no_overlap في قاعدة البيانات). */
export const SLOT_OCCUPYING: BookingStatus[] = [
  "pending_payment", "confirmed", "reschedule_requested", "refund_requested", "no_show", "completed",
];

/** الانتقالات اليدوية المسموح بها من لوحة الإدارة. */
export const MANUAL_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  pending_payment: ["cancelled"],
  confirmed: ["reschedule_requested", "refund_requested", "cancelled", "no_show", "completed"],
  reschedule_requested: ["confirmed", "cancelled", "refund_requested"],
  refund_requested: ["confirmed", "cancelled"],
  no_show: ["completed", "confirmed", "reschedule_requested", "refund_requested"],
  completed: ["no_show"],
  cancelled: [],
};
