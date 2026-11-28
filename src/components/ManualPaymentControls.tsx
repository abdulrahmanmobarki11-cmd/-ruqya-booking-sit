import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { markPaidAction, markUnpaidAction } from "@/app/coordinator/(panel)/pending/actions";

/** أزرار المنسق لحجز بانتظار التحويل البنكي. */
export function ManualPaymentControls({ bookingId, reference, paymentRequestUrl, back = "pending", count = 1, qrDataUrl = null }: {
  bookingId: string; reference: string; paymentRequestUrl: string | null; back?: "pending" | "booking"; count?: number; qrDataUrl?: string | null;
}) {
  const all = count > 1 ? ` (${count} مواعيد)` : "";
  return (
    <div className="stack">
      {paymentRequestUrl && (
        <a className="btn btn-wa btn-block" href={paymentRequestUrl} target="_blank" rel="noopener noreferrer">1. إرسال رسالة الدفع الموحدة عبر واتساب</a>
      )}
      {paymentRequestUrl && qrDataUrl && (
        <p className="small muted" style={{ margin: 0 }}>
          رابط واتساب ينقل النص فقط: <a href={qrDataUrl} download="bank-qr.png">نزّل صورة الباركود</a> ثم أرفقها في المحادثة نفسها.
        </p>
      )}
      <ActionForm action={markPaidAction}>
        <input type="hidden" name="id" value={bookingId} /><input type="hidden" name="back" value={back} />
        <div className="row">
          <input type="text" name="transferRef" placeholder="مرجع التحويل (اختياري)" aria-label="مرجع التحويل" style={{ flex: 1, minWidth: 160 }} />
          <SubmitButton className="btn" confirm={`هل تأكدت من وصول المبلغ في كشف الحساب للطلب ${reference}${all}؟ ستتأكد المواعيد وتُرسل رسائل التأكيد.`}>2. تم الدفع — تأكيد الحجز{all}</SubmitButton>
        </div>
      </ActionForm>
      <ActionForm action={markUnpaidAction}>
        <input type="hidden" name="id" value={bookingId} /><input type="hidden" name="back" value={back} />
        <SubmitButton className="btn btn-danger btn-block" confirm={`إلغاء الطلب ${reference}${all} لعدم السداد؟ ستُتاح المواعيد لغيره.`}>لم يدفع — إلغاء {count > 1 ? "المواعيد" : "الموعد"}{all}</SubmitButton>
      </ActionForm>
    </div>
  );
}
