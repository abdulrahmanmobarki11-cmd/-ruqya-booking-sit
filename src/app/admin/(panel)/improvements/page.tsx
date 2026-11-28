import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { formatDateTimeAr } from "@/lib/time";
import { addImprovementAction, decideImprovementAction, generateRuleSuggestionsAction } from "./actions";

const ST = { new: "جديد", in_review: "قيد المراجعة", accepted: "مقبول", rejected: "مرفوض", implemented: "منفّذ" } as const;
const SRC = { user: "مستخدم", rules: "قواعد المؤشرات", ai: "المساعد الذكي" } as const;

export default async function Improvements() {
  const user = await requireUser("improvements.manage");
  const rows = await db.selectFrom("improvements").selectAll().orderBy("created_at", "desc").limit(200).execute();
  return (
    <>
      <h1>فرص التحسين</h1>
      <div className="alert alert-info small">
        سجل مراجَع للاقتراحات. لا يغيّر النظام ولا المساعد الذكي الموقع أو قاعدة البيانات أو الأسعار أو الصلاحيات من تلقاء نفسه:
        كل تغيير يمر بقرار المدير ثم يُطبَّق يدويًا من الصفحة المختصة مع المعاينة، ويُحفظ في سجل النسخ القابل للرجوع.
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <ActionForm action={generateRuleSuggestionsAction}><SubmitButton className="btn btn-secondary">رصد اقتراحات من المؤشرات الحالية</SubmitButton></ActionForm>
      </div>
      <details className="card"><summary>إضافة اقتراح يدويًا</summary>
        <ActionForm action={addImprovementAction}>
          {(["title:العنوان", "problem:المشكلة أو المؤشر المرصود", "evidence:الدليل / الأرقام", "proposal:التحسين المقترح", "expected_impact:الأثر المتوقع", "risks:المخاطر أو المتطلبات"]).map((f) => {
            const [k, l] = f.split(":");
            return <div className="field" key={k}><label htmlFor={k}>{l}</label>{k === "title" ? <input id={k} name={k} /> : <textarea id={k} name={k} style={{ minHeight: 70 }} />}</div>;
          })}
          <SubmitButton>إضافة</SubmitButton>
        </ActionForm>
      </details>
      {rows.map((r) => (
        <section className="card" key={r.id}>
          <div className="spread"><h2 style={{ margin: 0 }}>{r.title}</h2><div className="row"><span className="badge">{SRC[r.source]}</span><span className="badge badge-info">{ST[r.status]}</span></div></div>
          <dl className="small">
            <dt><strong>المشكلة</strong></dt><dd>{r.problem}</dd>
            <dt><strong>الدليل</strong></dt><dd>{r.evidence}</dd>
            <dt><strong>المقترح</strong></dt><dd>{r.proposal}</dd>
            <dt><strong>الأثر المتوقع</strong></dt><dd>{r.expected_impact}</dd>
            <dt><strong>المخاطر/المتطلبات</strong></dt><dd>{r.risks}</dd>
          </dl>
          <p className="small muted">أُنشئ {formatDateTimeAr(r.created_at)}{r.decided_by_name && ` · آخر قرار: ${r.decided_by_name} ${r.decided_at ? formatDateTimeAr(r.decided_at) : ""}`}{r.decision_note && ` — ${r.decision_note}`}</p>
          <ActionForm action={decideImprovementAction} className="row">
            <input type="hidden" name="id" value={r.id} />
            <select name="status" defaultValue={r.status} aria-label="الحالة" style={{ maxWidth: 180 }}>
              {Object.entries(ST).map(([k, v]) => <option key={k} value={k} disabled={user.role !== "admin" && ["accepted", "rejected", "implemented"].includes(k)}>{v}</option>)}
            </select>
            <input name="note" placeholder="ملاحظة القرار" style={{ flex: 1, minWidth: 160 }} />
            <SubmitButton className="btn btn-sm">تحديث</SubmitButton>
          </ActionForm>
        </section>
      ))}
    </>
  );
}
