import { receiptsFor } from "@/lib/payments/receipts";
import { signedReceiptPath } from "@/lib/payments/receipt-link";
import type { ReceiptCheck } from "@/lib/payments/receipt-check";
import { RECEIPT_ACCEPT } from "@/lib/payments/receipt-file";
import { formatDayShortAr, formatWhenAr } from "@/lib/time";

const VERDICT: Record<string, [string, string]> = {
  pass: ["الفحص الآلي: مطابق مبدئيًا", "badge-success"], review: ["الفحص الآلي: يحتاج مراجعة", "badge-warning"],
  fail: ["الفحص الآلي: غير مطابق", "badge-danger"], unreadable: ["تعذّر الفحص الآلي", "badge-warning"], manual: ["صورة — مراجعة بصرية", "badge-info"],
};
const REVIEW: Record<string, [string, string]> = {
  pending: ["بانتظار المراجعة", "badge-warning"], accepted: ["مقبول", "badge-success"], rejected: ["مرفوض", "badge-danger"], superseded: ["استُبدل", ""],
};
const ICON: Record<ReceiptCheck["status"], string> = { pass: "✓", warn: "!", fail: "✗", info: "ℹ" };

/**
 * إيصالات التحويل لطلب الحجز: بيانات المحوّل والتاريخ كما أدخلها العميل، ومعاينة عبر رابط موقّع قصير الصلاحية،
 * ونتيجة الفحص الآلي (مؤشر مساعد فقط)، وسجل الإيصالات السابقة ونتيجة مراجعتها.
 */
export async function ReceiptPanel({ bookingId, userId, back = "pending" }: { bookingId: string; userId: string; back?: "pending" | "booking" }) {
  const receipts = await receiptsFor(bookingId);
  const [latest, ...older] = receipts;
  const view = (id: string) => signedReceiptPath(id, userId);
  const row = (r: (typeof receipts)[number], open: boolean) => {
    const checks = (r.checks as ReceiptCheck[]) ?? [];
    const isImg = r.mime.startsWith("image/");
    return (
      <details key={r.id} className="faq-item" open={open}>
        <summary>
          <span className={`badge ${REVIEW[r.review_status][1]}`}>{REVIEW[r.review_status][0]}</span>{" "}
          <span className="small">{formatWhenAr(r.created_at)} — رفعه {r.uploaded_by === "customer" ? "العميل" : "المنسق"}</span>
        </summary>
        <table className="summary" style={{ marginBottom: 8 }}><tbody>
          <tr><th>اسم المحوّل (كما أدخله)</th><td>{r.payer_name ?? <span className="muted">— (إيصال قديم بلا هذا الحقل)</span>}</td></tr>
          <tr><th>تاريخ الحوالة (كما أدخله)</th><td>{r.transfer_date ? formatDayShortAr(r.transfer_date) : "—"}</td></tr>
          <tr><th>إقرار العميل بوضوح الاسم والتاريخ</th><td>{r.uploaded_by === "customer" ? (r.acknowledged ? "نعم" : "لا") : "—"}</td></tr>
          <tr><th>الملف</th><td>{r.mime === "application/pdf" ? "PDF" : r.mime.replace("image/", "صورة ").toUpperCase()} · {Math.ceil(r.size_bytes / 1024)} ك.ب</td></tr>
          {r.review_status !== "pending" && r.review_status !== "superseded" && (
            <tr><th>نتيجة المراجعة</th><td>{REVIEW[r.review_status][0]}{r.review_reason ? ` — ${r.review_reason}` : ""}{r.reviewer_name ? ` (${r.reviewer_name}${r.reviewed_at ? "، " + formatWhenAr(r.reviewed_at) : ""})` : ""}</td></tr>
          )}
        </tbody></table>
        {open && isImg && (
          // eslint-disable-next-line @next/next/no-img-element -- رابط موقّع قصير الصلاحية، لا يُحسَّن ولا يُخزَّن
          <img src={view(r.id)} alt="معاينة إيصال التحويل" loading="lazy" style={{ maxWidth: "100%", maxHeight: 520, display: "block", margin: "0 auto 8px", border: "1px solid var(--border)", borderRadius: 8 }} />
        )}
        <p className="small" style={{ marginTop: 0 }}>
          <a href={view(r.id)} target="_blank" rel="noopener noreferrer">فتح الإيصال{isImg ? " بالحجم الكامل" : " (PDF)"}</a>
          <span className="muted"> — الرابط صالح 5 دقائق ويُسجَّل فتحه</span>
        </p>
        <p className="small" style={{ margin: "0 0 4px" }}><span className={`badge ${VERDICT[r.verdict]?.[1] ?? ""}`}>{VERDICT[r.verdict]?.[0] ?? r.verdict}</span></p>
        <ul className="small" style={{ listStyle: "none", paddingInlineStart: 0, marginTop: 4 }}>
          {checks.map((c, i) => (
            <li key={i} style={{ marginBottom: 4, color: c.status === "fail" ? "var(--danger)" : c.status === "warn" ? "var(--warning)" : undefined }}>
              <strong aria-hidden="true">{ICON[c.status]}</strong> {c.note}
            </li>
          ))}
        </ul>
      </details>
    );
  };
  return (
    <div className="receipts">
      <h3 style={{ marginBottom: 6 }}>إيصال التحويل</h3>
      {!latest && <p className="small muted" style={{ marginTop: 0 }}>لم يُرفع إيصال بعد.</p>}
      {latest && row(latest, true)}
      {older.length > 0 && (
        <>
          <h4 style={{ margin: "10px 0 6px" }}>الإيصالات السابقة ({older.length})</h4>
          {older.map((r) => row(r, false))}
        </>
      )}
      <p className="small muted">الفحص الآلي مؤشر مساعد ولا يثبت صحة الإيصال. قبل «تأكيد وصول التحويل» تحقق من وصول المبلغ في كشف حساب البنك.</p>
      <details>
        <summary className="small" style={{ cursor: "pointer" }}>رفع إيصال وصل عبر واتساب</summary>
        <form method="post" action="/api/admin/receipts" encType="multipart/form-data" className="stack" style={{ marginTop: 8 }}>
          <input type="hidden" name="bookingId" value={bookingId} />
          <input type="hidden" name="back" value={back} />
          <div className="filters">
            <div className="field"><label htmlFor={`pn-${bookingId}`}>اسم المحوّل</label><input id={`pn-${bookingId}`} name="payerName" required minLength={3} maxLength={100} /></div>
            <div className="field"><label htmlFor={`td-${bookingId}`}>تاريخ الحوالة</label><input id={`td-${bookingId}`} name="transferDate" type="date" required dir="ltr" /></div>
          </div>
          <input type="file" name="file" accept={RECEIPT_ACCEPT} required aria-label="ملف الإيصال" />
          <button className="btn btn-secondary btn-sm" type="submit">رفع الإيصال</button>
        </form>
      </details>
    </div>
  );
}

export const RECEIPT_NOTICE: Record<string, [string, string]> = {
  ok: ["alert-success", "رُفع الإيصال. الحالة: «الإيصال مرفوع — بانتظار مراجعة المنسق»."],
  dup: ["alert-info", "هذا الإيصال مرفوع سابقًا لهذا الطلب."],
  type: ["alert-danger", "يُقبل JPG أو PNG أو WEBP أو PDF فقط، ويجب أن يطابق نوع الملف محتواه."],
  size: ["alert-danger", "حجم الملف أكبر من الحد المسموح."],
  empty: ["alert-danger", "اختر ملف الإيصال أولًا."],
  payer: ["alert-danger", "اكتب اسم المحوّل."],
  date: ["alert-danger", "تاريخ الحوالة غير صحيح."],
  read: ["alert-danger", "تعذّرت قراءة الملف."],
  many: ["alert-danger", "وصل هذا الطلب إلى الحد الأقصى لعدد الإيصالات."],
  closed: ["alert-danger", "هذا الطلب لم يعد بانتظار الدفع."],
  notfound: ["alert-danger", "الحجز غير موجود."],
};
