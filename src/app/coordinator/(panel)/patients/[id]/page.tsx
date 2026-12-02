import Link from "next/link";
import { readCaseNote } from "@/lib/booking/case-note";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { PatientTags } from "@/components/PatientTags";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { decrypt } from "@/lib/crypto";
import { BOOKING_STATUS_AR, PAYMENT_STATUS_AR } from "@/lib/booking/statuses";
import { patientSummaries } from "@/lib/patients/summary";
import { getSetting } from "@/lib/settings";
import { addDays, formatDayAr, formatSar, formatTimeAr } from "@/lib/time";
import { savePatientAction } from "../actions";

export default async function PatientPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("bookings.view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [map, schedule, booking] = await Promise.all([patientSummaries([id]), getSetting("schedule"), getSetting("booking")]);
  const s = map.get(id);
  if (!s) notFound();
  const p = s.patient;
  let nid = "—";
  try { nid = decrypt(p.national_id_enc); } catch { /* ignore */ }
  const visits = await db.selectFrom("bookings").select(["id", "reference", "day", "slot_start", "status", "payment_status", "price_halalas", "discount_halalas", "cancel_reason", "case_note_enc"])
    .where("patient_id", "=", id).orderBy("slot_start", "desc").execute();
  const labels = Object.fromEntries(schedule.periods.map((x) => [x.key, x.label]));
  const gapMode = p.min_gap_days === 7 ? "weekly" : p.min_gap_days === 1 ? "consecutive" : p.min_gap_days ? "custom" : "default";
  const nextAllowed = s.lastVisit ? addDays(s.lastVisit, s.gapDays) : null;

  return (
    <>
      <p><Link href="/coordinator/patients">← المرضى</Link></p>
      <h1>{p.name}</h1>
      <p><PatientTags s={s} periodLabels={labels} /></p>
      <div className="stats">
        <div className="stat"><div className="v">{s.visits}</div><div className="k">زيارات مكتملة</div></div>
        <div className="stat"><div className="v" style={{ fontSize: "1rem" }}>{s.lastVisit ? formatDayAr(s.lastVisit) : "—"}</div><div className="k">آخر زيارة</div></div>
        <div className="stat"><div className="v">{s.gapDays}</div><div className="k">أيام بين الزيارات{s.gapReason === "discount" ? " (بسبب الخصم)" : s.gapReason === "exception" ? " (استثناء)" : ""}</div></div>
        <div className="stat"><div className="v">{formatSar(s.paidHalalas)}</div><div className="k">إجمالي المدفوع</div></div>
      </div>

      <div className="grid-2">
        <section className="card">
          <h2>البيانات</h2>
          <table className="summary"><tbody>
            <tr><th>الجوال (واتساب)</th><td dir="ltr" style={{ textAlign: "end" }}>{p.phone}</td></tr>
            <tr><th>العمر</th><td>{p.age ?? "—"}</td></tr>
            <tr><th>الهوية / الإقامة</th><td dir="ltr" style={{ textAlign: "end" }}>{nid}</td></tr>
            <tr><th>أقرب تاريخ يحق له الحجز</th><td>{nextAllowed ? formatDayAr(nextAllowed) : "بلا قيد (لا زيارات مكتملة)"}</td></tr>
          </tbody></table>
        </section>

        <section className="card">
          <h2>تعليمات الشيخ والاستثناءات</h2>
          <ActionForm action={savePatientAction}>
            <input type="hidden" name="id" value={p.id} />
            <div className="field"><label htmlFor="preferredPeriod">الشيخ يفضّل زيارته في</label>
              <select id="preferredPeriod" name="preferredPeriod" defaultValue={p.preferred_period ?? ""}>
                <option value="">بلا تفضيل</option>
                {schedule.periods.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
              </select>
              <div className="hint">تظهر للعميل أيقونة بذلك عند الحجز، ويبقى الاختيار له.</div></div>
            <div className="field"><label htmlFor="discount">خصم من مبلغ الحجز (ريال)</label>
              <select id="discount" name="discount" defaultValue={String(p.discount_halalas / 100)}>
                <option value="0">بدون خصم</option>{[30, 35, 40, 45, 50].map((v) => <option key={v} value={v}>{v} ريال — يدفع {(booking.priceHalalas / 100) - v} ريال</option>)}
              </select>
              <div className="hint">مع الخصم لا يحق له الحضور إلا مرة كل {booking.discountGapDays} يومًا (ما لم يُحدَّد استثناء أدناه).</div></div>
            <div className="field"><label htmlFor="gapMode">الفاصل بين الزيارات</label>
              <select id="gapMode" name="gapMode" defaultValue={gapMode}>
                <option value="default">القاعدة العامة ({p.discount_halalas > 0 ? `${booking.discountGapDays} يومًا للخصم` : `${booking.minGapDays} يومًا`})</option>
                <option value="weekly">استثناء: كل أسبوع مرة (7 أيام)</option>
                <option value="consecutive">استثناء: يسمح بأيام متتالية</option>
                <option value="custom">استثناء: عدد أيام محدد</option>
              </select></div>
            <div className="field"><label htmlFor="gapDays">عدد الأيام (للخيار المحدد)</label><input id="gapDays" name="gapDays" type="number" min={1} max={365} defaultValue={p.min_gap_days ?? ""} /></div>
            <label className="checkbox"><input type="checkbox" name="allowOnce" value="1" defaultChecked={p.allow_once} /> السماح له بحجز واحد الآن خارج القاعدة (يُلغى تلقائيًا بعد استخدامه)</label>
            <div className="field" style={{ marginTop: 10 }}><label htmlFor="notes">ملاحظات المنسق (لا تُعرض للعميل)</label><textarea id="notes" name="notes" defaultValue={p.notes ?? ""} maxLength={500} style={{ minHeight: 70 }} /></div>
            <SubmitButton>حفظ</SubmitButton>
          </ActionForm>
        </section>
      </div>

      <section className="card">
        <h2>ملاحظات الحالة</h2>
        {visits.filter((v) => v.case_note_enc).length === 0 && <p className="muted small">لا توجد ملاحظات بعد. تُكتب من «مواعيد اليوم» أو صفحة الحجز.</p>}
        <ul>
          {visits.filter((v) => v.case_note_enc).map((v) => (
            <li key={v.id} style={{ marginBottom: 8 }}>
              <strong>{formatDayAr(v.day)}</strong> (<Link href={`/coordinator/bookings/${v.id}`} dir="ltr">{v.reference}</Link>):
              <div style={{ whiteSpace: "pre-line" }}>{readCaseNote(v.case_note_enc)}</div>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2>كل الزيارات والحجوزات ({visits.length})</h2>
        <div className="table-wrap"><table className="data">
          <thead><tr><th>التاريخ</th><th>الوقت</th><th>رقم الحجز</th><th>الحالة</th><th>الدفع</th><th>المبلغ</th></tr></thead>
          <tbody>{visits.map((v) => (
            <tr key={v.id}><td>{formatDayAr(v.day)}</td><td>{formatTimeAr(v.slot_start)}</td>
              <td><Link href={`/coordinator/bookings/${v.id}`} dir="ltr">{v.reference}</Link></td>
              <td>{BOOKING_STATUS_AR[v.status]}{v.cancel_reason === "unpaid_deadline" && " (عدم سداد)"}</td><td>{PAYMENT_STATUS_AR[v.payment_status]}</td>
              <td>{formatSar(v.price_halalas)}{v.discount_halalas > 0 && <span className="small muted"> (خصم {v.discount_halalas / 100})</span>}</td></tr>
          ))}</tbody>
        </table></div>
      </section>
    </>
  );
}
