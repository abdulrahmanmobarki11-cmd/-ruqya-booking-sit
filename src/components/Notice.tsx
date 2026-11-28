/** رسائل نتيجة ثابتة تُعرض بعد إعادة التوجيه (مفاتيح محددة فقط — لا يُعرض نص من الرابط). */
const NOTICES: Record<string, [string, "success" | "info"]> = {
  refund_done: ["تم الاسترداد وتأكد من بوابة الدفع.", "success"],
  refund_pending: ["أُرسل طلب الاسترداد للبوابة، وحالته «قيد الاسترداد» حتى تؤكده.", "info"],
  request_approved_reschedule: ["تم قبول الطلب وإعادة الجدولة.", "success"],
  request_approved_refund: ["تم اعتماد طلب الاسترداد. نفّذه من صفحة المدفوعات (صلاحية الاسترداد مطلوبة).", "success"],
  request_rejected: ["تم رفض الطلب وتسجيل القرار.", "success"],
};
export function Notice({ code }: { code?: string }) {
  const n = code ? NOTICES[code] : undefined;
  if (!n) return null;
  return <div className={`alert alert-${n[1]}`} role="status">{n[0]}</div>;
}
