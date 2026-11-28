import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { formatDateTimeAr } from "@/lib/time";

export default async function Audit({ searchParams }: { searchParams: Promise<{ action?: string }> }) {
  await requireUser("audit.view");
  const sp = await searchParams;
  let q = db.selectFrom("audit_log").selectAll().orderBy("created_at", "desc").limit(300);
  if (sp.action) q = q.where("action", "like", `${sp.action.replace(/[%_]/g, "")}%`);
  const rows = await q.execute();
  return (
    <>
      <h1>سجل التدقيق</h1>
      <form method="get" className="row" style={{ marginBottom: 12 }}><input name="action" defaultValue={sp.action} placeholder="تصفية حسب الإجراء (مثل login أو refund)" dir="ltr" style={{ maxWidth: 320 }} /><button className="btn btn-sm">تصفية</button></form>
      <div className="table-wrap"><table className="data"><thead><tr><th>الوقت</th><th>المستخدم</th><th>الإجراء</th><th>الهدف</th><th>تفاصيل</th><th>IP</th></tr></thead><tbody>
        {rows.map((r) => <tr key={r.id}><td>{formatDateTimeAr(r.created_at)}</td><td>{r.user_name ?? "—"}</td><td dir="ltr">{r.action}</td><td dir="ltr">{r.target}</td>
          <td className="wrap small" dir="ltr">{r.details ? JSON.stringify(r.details) : ""}</td><td dir="ltr">{r.ip}</td></tr>)}
      </tbody></table></div>
    </>
  );
}
