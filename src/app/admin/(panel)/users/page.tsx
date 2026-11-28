import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { GRANTABLE, PERMISSIONS, ROLE_LABELS } from "@/lib/auth/permissions";
import { formatDateTimeAr } from "@/lib/time";
import { createUserAction, resetUserAction, updateUserAction } from "./actions";

export default async function Users() {
  const me = await requireUser("users.manage");
  const users = await db.selectFrom("users").select(["id", "email", "name", "role", "extra_permissions", "is_active", "totp_enabled", "last_login_at", "locked_until"]).orderBy("created_at").execute();
  return (
    <>
      <h1>المستخدمون والصلاحيات</h1>
      <div className="alert alert-info small">
        <strong>المدير:</strong> كل الصلاحيات. <strong>المنسق:</strong> الحجوزات والتقويم والإجازات والطلبات والرسائل والتقارير، بلا استرداد فعلي أو إعدادات أمان أو سعر إلا بمنح صريح.
        <strong> مشاهد التقارير:</strong> الرئيسية والتقارير المجمّعة فقط. الأسرار والمفاتيح لا تُدار من اللوحة إطلاقًا؛ هي متغيرات بيئة لدى الاستضافة.
      </div>
      <details className="card"><summary>إضافة مستخدم</summary>
        <ActionForm action={createUserAction}>
          <div className="filters">
            <div className="field"><label>الاسم</label><input name="name" required /></div>
            <div className="field"><label>البريد</label><input name="email" type="email" dir="ltr" required /></div>
            <div className="field"><label>الدور</label><select name="role" defaultValue="coordinator">{Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k} disabled={k === "admin" && me.role !== "admin"}>{v}</option>)}</select></div>
          </div>
          <SubmitButton>إضافة</SubmitButton>
        </ActionForm>
      </details>
      {users.map((u) => (
        <section className="card" key={u.id}>
          <div className="spread"><h2 style={{ margin: 0 }}>{u.name} <span className="small muted" dir="ltr">{u.email}</span></h2>
            <div className="row">{u.totp_enabled ? <span className="badge badge-success">تحقق ثنائي</span> : <span className="badge badge-warning">بلا تحقق ثنائي</span>}{!u.is_active && <span className="badge badge-danger">معطّل</span>}</div></div>
          <p className="small muted">آخر دخول: {u.last_login_at ? formatDateTimeAr(u.last_login_at) : "—"}{u.locked_until && u.locked_until > new Date() && " · مقفل مؤقتًا"}</p>
          <ActionForm action={updateUserAction}>
            <input type="hidden" name="id" value={u.id} />
            <div className="filters">
              <div className="field"><label>الدور</label><select name="role" defaultValue={u.role}>{Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
              <div className="field"><label className="checkbox"><input type="checkbox" name="active" value="1" defaultChecked={u.is_active} /> الحساب مفعّل</label></div>
            </div>
            {u.role !== "admin" && (
              <fieldset><legend className="small">صلاحيات إضافية ممنوحة صراحة</legend>
                <div className="row">{GRANTABLE.map((p) => <label key={p} className="checkbox small"><input type="checkbox" name="extra" value={p} defaultChecked={u.extra_permissions.includes(p)} /> {PERMISSIONS[p]}</label>)}</div>
              </fieldset>
            )}
            <SubmitButton className="btn btn-sm">حفظ</SubmitButton>
          </ActionForm>
          <details style={{ marginTop: 8 }}><summary className="small">إعادة تعيين كلمة المرور</summary>
            <ActionForm action={resetUserAction} className="row"><input type="hidden" name="id" value={u.id} />
              <label className="checkbox small"><input type="checkbox" name="resetMfa" value="1" /> إلغاء التحقق الثنائي أيضًا</label>
              <SubmitButton className="btn btn-secondary btn-sm" confirm="إعادة تعيين كلمة المرور وإنهاء جلساته؟">إعادة تعيين</SubmitButton></ActionForm>
          </details>
        </section>
      ))}
    </>
  );
}
