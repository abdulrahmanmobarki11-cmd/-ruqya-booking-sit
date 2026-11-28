import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { markPaidAction, markUnpaidAction } from "@/app/coordinator/(panel)/pending/actions";

/** أزرار المنسق لحجز بانتظار التحويل البنكي. */
export function ManualPaymentControls({ bookingId, reference, paymentRequestUrl, back = "pending" }: {
  bookingId: string; reference: string; paymentRequestUrl: string | null; back?: "pending" | "booking";
}) {
  return (
    <div className="stack">
      {paymentRequestUrl && (
        <a className="btn btn-wa btn-block" href={paymentRequestUrl} target="_blank" rel="noopener noreferrer">1. إرسال طلب الدفع للعميل عبر واتساب</a>
      )}
      <ActionForm action={markPaidAction}>
        <input type="hidden" name="id" value={bookingId} /><input type="hidden" name="back" value={back} />
        <div className="row">
          <input type="text" name="transferRef" placeholder="مرجع التحويل (اختياري)" aria-label="مرجع التحويل" style={{ flex: 1, minWidth: 160 }} />
          <SubmitButton className="btn" confirm={`تأكيد استلام التحويل للحجز ${reference}؟ سيتأكد الموعد وتُرسل رسالة التأكيد.`}>2. تم الدفع — تأكيد الحجز</SubmitButton>
        </div>
      </ActionForm>
      <ActionForm action={markUnpaidAction}>
        <input type="hidden" name="id" value={bookingId} /><input type="hidden" name="back" value={back} />
        <SubmitButton className="btn btn-danger btn-block" confirm={`إلغاء الحجز ${reference} لعدم السداد؟ سيُتاح الموعد لغيره.`}>لم يدفع — إلغاء الموعد</SubmitButton>
      </ActionForm>
    </div>
  );
}
