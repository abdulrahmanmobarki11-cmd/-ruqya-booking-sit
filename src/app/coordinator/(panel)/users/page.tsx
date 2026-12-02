import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { formatDateTimeAr } from "@/lib/time";
import { createUserAction, resetUserAction, setActiveAction } from "./actions";

export default async function Users() {
  const me = await requireUser("users.manage");
  const users = await db.selectFrom("users").select(["id", "email", "name", "is_active", "totp_enabled", "last_login_at", "locked_until"]).orderBy("created_at").execute();
  return (
    <>
      <h1>حسابات المنسقين</h1>
      <div className="alert alert-info small">
        للموقع واجهتان فقط: واجهة العميل، وواجهة المنسق. كل حساب منسق يملك الصلاحيات كاملة، وكل إجراء حساس يُسجَّل باسم صاحبه في سجل التدقيق.
        يُنصح بحساب مستقل لكل شخص وتفعيل التحقق الثنائي. المفاتيح السرية لا تُدار من هنا؛ هي متغيرات بيئة لدى الاستضافة.
      </div>
      <details className="card"><summary>إضافة حساب منسق</summary>
        <ActionForm action={createUserAction}>
          <div className="filters">
            <div className="field"><label>الاسم</label><input name="name" required /></div>
            <div className="field"><label>البريد</label><input name="email" type="email" dir="ltr" required /></div>
          </div>
          <SubmitButton>إضافة</SubmitButton>
        </ActionForm>
      </details>
      {users.map((u) => (
        <section className="card" key={u.id}>
          <div className="spread"><h2 style={{ margin: 0 }}>{u.name} <span className="small muted" dir="ltr">{u.email}</span>{u.id === me.id && <span className="small muted"> (أنت)</span>}</h2>
            <div className="row">{u.totp_enabled ? <span className="badge badge-success">تحقق ثنائي</span> : <span className="badge badge-warning">بلا تحقق ثنائي</span>}{!u.is_active && <span className="badge badge-danger">معطّل</span>}</div></div>
          <p className="small muted">آخر دخول: {u.last_login_at ? formatDateTimeAr(u.last_login_at) : "—"}{u.locked_until && u.locked_until > new Date() && " · مقفل مؤقتًا"}</p>
          <div className="row">
            {u.id !== me.id && (
              <ActionForm action={setActiveAction}><input type="hidden" name="id" value={u.id} /><input type="hidden" name="active" value={u.is_active ? "0" : "1"} />
                <SubmitButton className="btn btn-secondary btn-sm" confirm={u.is_active ? "تعطيل هذا الحساب وإنهاء جلساته؟" : undefined}>{u.is_active ? "تعطيل الحساب" : "تفعيل الحساب"}</SubmitButton></ActionForm>
            )}
          </div>
          <details style={{ marginTop: 8 }}><summary className="small">إعادة تعيين كلمة المرور</summary>
            <ActionForm action={resetUserAction} className="row"><input type="hidden" name="id" value={u.id} />
              <label className="checkbox small"><input type="checkbox" name="resetMfa" value="1" /> إلغاء التحقق الثنائي أيضًا</label>
              <SubmitButton className="btn btn-secondary btn-sm" confirm="إعادة تعيين كلمة المرور وإنهاء الجلسات؟">إعادة تعيين</SubmitButton></ActionForm>
          </details>
        </section>
      ))}
    </>
  );
}
