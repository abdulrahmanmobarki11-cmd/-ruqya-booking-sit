import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { markPaidAction, markUnpaidAction, rejectReceiptAction } from "@/app/coordinator/(panel)/pending/actions";
import { REJECT_REASONS } from "@/lib/booking/payment-stage";

/**
 * قرارات المنسق لطلب بانتظار التحويل البنكي:
 * - «تأكيد وصول التحويل»: بعد التحقق من الإيصال ومن وصول المبلغ في كشف الحساب. إن لم يؤكد ظهور اسم المحوّل
 *   وتاريخ الحوالة (أو لا يوجد إيصال) يلزم سبب استثنائي يُسجَّل في سجل التدقيق.
 * - «رفض الإيصال وطلب إعادة رفعه» بسبب واضح.
 * - «إلغاء الحجز» (عدم السداد) — قرار المنسق، ولا إلغاء آلي ما لم يُفعَّل في الإعدادات.
 */
export function ManualPaymentControls({ bookingId, reference, paymentRequestUrl, back = "pending", count = 1, qrDataUrl = null, hasPendingReceipt = false }: {
  bookingId: string; reference: string; paymentRequestUrl: string | null; back?: "pending" | "booking"; count?: number; qrDataUrl?: string | null;
  hasPendingReceipt?: boolean;
}) {
  const all = count > 1 ? ` (${count} مواعيد)` : "";
  return (
    <div className="stack">
      {paymentRequestUrl && (
        <a className="btn btn-wa btn-block" href={paymentRequestUrl} target="_blank" rel="noopener noreferrer">إرسال رسالة الدفع الموحدة عبر واتساب</a>
      )}
      {paymentRequestUrl && qrDataUrl && (
        <p className="small muted" style={{ margin: 0 }}>
          رابط واتساب ينقل النص فقط: <a href={qrDataUrl} download="bank-qr.png">نزّل صورة الباركود</a> ثم أرفقها في المحادثة نفسها.
        </p>
      )}

      <details className="card" open={hasPendingReceipt} style={{ margin: 0 }}>
        <summary>تأكيد وصول التحويل{all}</summary>
        <ActionForm action={markPaidAction}>
          <input type="hidden" name="id" value={bookingId} /><input type="hidden" name="back" value={back} />
          <label className="checkbox"><input type="checkbox" name="nameVisible" value="1" /> تحققت أن اسم المحوّل ظاهر في الإيصال</label>
          <label className="checkbox"><input type="checkbox" name="dateVisible" value="1" /> تحققت أن تاريخ الحوالة ظاهر في الإيصال</label>
          <div className="field" style={{ marginTop: 8 }}>
            <label htmlFor={`ex-${bookingId}`}>سبب استثنائي (مطلوب فقط إن لم تتحقق من الأمرين أعلاه، أو لا يوجد إيصال)</label>
            <input id={`ex-${bookingId}`} name="exceptionReason" maxLength={300} placeholder="مثال: تأكدت من وصول المبلغ في كشف الحساب باسم المحوّل نفسه" />
          </div>
          <div className="row">
            <input type="text" name="transferRef" placeholder="مرجع التحويل من كشف الحساب (اختياري)" aria-label="مرجع التحويل" style={{ flex: 1, minWidth: 160 }} />
            <SubmitButton className="btn" confirm={`هل تأكدت من وصول المبلغ في كشف الحساب للطلب ${reference}${all}؟ ستتأكد المواعيد وتُرسل رسائل التأكيد.`}>تأكيد وصول التحويل</SubmitButton>
          </div>
        </ActionForm>
      </details>

      {hasPendingReceipt && (
        <details className="card" style={{ margin: 0 }}>
          <summary>رفض الإيصال وطلب إعادة رفعه</summary>
          <ActionForm action={rejectReceiptAction}>
            <input type="hidden" name="id" value={bookingId} /><input type="hidden" name="back" value={back} />
            <div className="field">
              <label htmlFor={`rr-${bookingId}`}>سبب الرفض</label>
              <select id={`rr-${bookingId}`} name="reason" required defaultValue="">
                <option value="" disabled>اختر السبب</option>
                {Object.entries(REJECT_REASONS).map(([k, [ar]]) => <option key={k} value={k}>{ar}</option>)}
              </select>
            </div>
            <div className="field"><label htmlFor={`rn-${bookingId}`}>توضيح (اختياري، ومطلوب مع «سبب آخر»)</label><input id={`rn-${bookingId}`} name="note" maxLength={200} /></div>
            <SubmitButton className="btn btn-secondary" confirm="رفض الإيصال وطلب إيصال بديل من العميل؟">رفض الإيصال وطلب إعادة رفعه</SubmitButton>
          </ActionForm>
        </details>
      )}

      <ActionForm action={markUnpaidAction}>
        <input type="hidden" name="id" value={bookingId} /><input type="hidden" name="back" value={back} />
        <SubmitButton className="btn btn-danger btn-block" confirm={`إلغاء الطلب ${reference}${all} لعدم السداد؟ ستُتاح المواعيد لغيره.`}>إلغاء الحجز (لم يدفع){all}</SubmitButton>
      </ActionForm>
    </div>
  );
}
