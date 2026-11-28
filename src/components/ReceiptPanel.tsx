import { receiptsFor } from "@/lib/payments/receipts";
import { VERDICT_AR, type ReceiptCheck, type Verdict } from "@/lib/payments/receipt-check";
import { formatWhenAr } from "@/lib/time";

const BADGE: Record<Verdict, string> = { pass: "badge-success", review: "badge-warning", fail: "badge-danger", unreadable: "badge-warning" };
const ICON: Record<ReceiptCheck["status"], string> = { pass: "✓", warn: "!", fail: "✗", info: "ℹ" };

/**
 * إيصالات التحويل لطلب الحجز مع نتيجة الفحص الآلي المبدئي.
 * الفحص مؤشر مساعد فقط: التأكيد بعد مطابقة كشف الحساب البنكي ثم «تم الدفع».
 */
export async function ReceiptPanel({ bookingId, back = "pending" }: { bookingId: string; back?: "pending" | "booking" }) {
  const receipts = await receiptsFor(bookingId);
  return (
    <div className="receipts">
      <h3 style={{ marginBottom: 6 }}>إيصالات التحويل</h3>
      {receipts.length === 0 && <p className="small muted" style={{ marginTop: 0 }}>لم يُرفع إيصال بعد.</p>}
      {receipts.map((r) => {
        const checks = (r.checks as ReceiptCheck[]) ?? [];
        return (
          <details key={r.id} className="faq-item" open={r === receipts[0]}>
            <summary>
              <span className={`badge ${BADGE[r.verdict]}`}>{VERDICT_AR[r.verdict]}</span>{" "}
              <span className="small">{formatWhenAr(r.created_at)} — رفعه {r.uploaded_by === "customer" ? "العميل" : "المنسق"}</span>
            </summary>
            <ul className="small" style={{ listStyle: "none", paddingInlineStart: 0 }}>
              {checks.map((c, i) => (
                <li key={i} style={{ marginBottom: 4, color: c.status === "fail" ? "var(--danger)" : c.status === "warn" ? "var(--warning)" : undefined }}>
                  <strong aria-hidden="true">{ICON[c.status]}</strong> {c.note}
                </li>
              ))}
            </ul>
            <p className="small" style={{ marginTop: 0 }}><a href={`/api/admin/receipts/${r.id}`} target="_blank" rel="noopener noreferrer">فتح الإيصال (PDF)</a></p>
          </details>
        );
      })}
      <p className="small muted">الفحص الآلي مؤشر مساعد ولا يثبت صحة الإيصال. قبل «تم الدفع» تأكد من وصول المبلغ في كشف حساب البنك.</p>
      <form method="post" action="/api/admin/receipts" encType="multipart/form-data" className="row">
        <input type="hidden" name="bookingId" value={bookingId} />
        <input type="hidden" name="back" value={back} />
        <input type="file" name="file" accept="application/pdf,.pdf" required aria-label="إيصال وصل عبر واتساب (PDF)" style={{ flex: 1, minWidth: 180 }} />
        <button className="btn btn-secondary btn-sm" type="submit">رفع إيصال وصل عبر واتساب</button>
      </form>
    </div>
  );
}

export const RECEIPT_NOTICE: Record<string, [string, string]> = {
  ok: ["alert-success", "رُفع الإيصال وفُحص. راجع النتيجة أدناه."],
  dup: ["alert-info", "هذا الإيصال مرفوع سابقًا لهذا الطلب."],
  type: ["alert-danger", "يُقبل ملف PDF فقط."],
  empty: ["alert-danger", "اختر ملف الإيصال أولًا."],
  read: ["alert-danger", "تعذّرت قراءة الملف."],
  many: ["alert-danger", "وصل هذا الطلب إلى الحد الأقصى لعدد الإيصالات."],
  closed: ["alert-danger", "هذا الطلب لم يعد بانتظار الدفع."],
};
