import Link from "next/link";
import { sql } from "kysely";
import { PatientTags } from "@/components/PatientTags";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { blindIndex } from "@/lib/crypto";
import { patientSummaries } from "@/lib/patients/summary";
import { getSetting } from "@/lib/settings";
import { formatDayShortAr, formatSar, riyadhDay } from "@/lib/time";
import { normalizeNationalId, normalizePhone } from "@/lib/validation";

export default async function Patients({ searchParams }: { searchParams: Promise<{ q?: string; filter?: string }> }) {
  await requireUser("bookings.view");
  const sp = await searchParams;
  const term = sp.q?.trim() ?? "";
  let q = db.selectFrom("patients").select("id").orderBy("updated_at", "desc").limit(200);
  if (term) {
    const nid = normalizeNationalId(term), phone = normalizePhone(term);
    q = nid ? q.where("national_id_hash", "=", blindIndex(nid))
      : q.where((eb) => eb.or([eb("name", "ilike", `%${term.replace(/[%_]/g, "")}%`), eb("phone", "like", `%${(phone ?? term).replace(/\D/g, "") || "__none__"}%`)]));
  }
  if (sp.filter === "pref") q = q.where("preferred_period", "is not", null);
  if (sp.filter === "discount") q = q.where("discount_halalas", ">", 0);
  if (sp.filter === "exception") q = q.where((eb) => eb.or([eb("min_gap_days", "is not", null), eb("allow_once", "=", true)]));
  const ids = (await q.execute()).map((r) => r.id);
  const [map, schedule] = await Promise.all([patientSummaries(ids), getSetting("schedule")]);
  const labels = Object.fromEntries(schedule.periods.map((p) => [p.key, p.label]));
  const rows = ids.map((id) => map.get(id)!).filter(Boolean);

  const monthStart = riyadhDay().slice(0, 8) + "01";
  const k = (await sql<{ total: string; new_month: string; returning_month: string }>`
    WITH firsts AS (SELECT patient_id, min(day) AS first_day FROM bookings WHERE status = 'completed' AND patient_id IS NOT NULL GROUP BY patient_id),
    month AS (SELECT DISTINCT patient_id FROM bookings WHERE status = 'completed' AND day >= ${monthStart} AND patient_id IS NOT NULL)
    SELECT (SELECT count(*) FROM patients)::text AS total,
      (SELECT count(*) FROM month m JOIN firsts f USING (patient_id) WHERE f.first_day >= ${monthStart})::text AS new_month,
      (SELECT count(*) FROM month m JOIN firsts f USING (patient_id) WHERE f.first_day < ${monthStart})::text AS returning_month`.execute(db)).rows[0];

  return (
    <>
      <h1>المرضى</h1>
      <div className="stats">
        <div className="stat"><div className="v">{k.total}</div><div className="k">كل الملفات</div></div>
        <div className="stat"><div className="v">{k.new_month}</div><div className="k">عملاء جدد حضروا هذا الشهر</div></div>
        <div className="stat"><div className="v">{k.returning_month}</div><div className="k">عملاء كرروا الزيارة هذا الشهر</div></div>
      </div>
      <form className="card filters" method="get">
        <div className="field"><label htmlFor="q">بحث</label><input id="q" name="q" type="search" defaultValue={term} placeholder="الاسم أو الجوال أو الهوية" /></div>
        <div className="field"><label htmlFor="filter">تصفية</label>
          <select id="filter" name="filter" defaultValue={sp.filter ?? ""}><option value="">الكل</option><option value="pref">يفضّل الشيخ فترة معيّنة</option>
            <option value="discount">لهم خصم</option><option value="exception">لهم استثناء</option></select></div>
        <button className="btn">بحث</button>
      </form>
      <div className="table-wrap"><table className="data">
        <thead><tr><th>المريض</th><th>العلامات</th><th>الزيارات</th><th>آخر زيارة</th><th>المدفوع</th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={5} className="muted">لا توجد نتائج.</td></tr>}
          {rows.map((s) => (
            <tr key={s.patient.id}>
              <td><Link href={`/coordinator/patients/${s.patient.id}`}>{s.patient.name}</Link><div className="small muted" dir="ltr" style={{ textAlign: "end" }}>{s.patient.phone}</div></td>
              <td className="wrap"><PatientTags s={s} periodLabels={labels} /></td>
              <td>{s.visits}</td>
              <td>{s.lastVisit ? formatDayShortAr(s.lastVisit) : "—"}</td>
              <td>{formatSar(s.paidHalalas)}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <p className="small muted">«عميل جديد» من لم يحضر أي زيارة مكتملة بعد. يُنشأ ملف المريض تلقائيًا عند أول حجز برقم هويته.</p>
    </>
  );
}
