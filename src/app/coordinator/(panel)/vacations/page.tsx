import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { nextOpenDayAfter } from "@/lib/booking/availability";
import { formatDayAr, riyadhDay, tzOffsetMinutes } from "@/lib/time";
import { createVacationAction, deleteAnnouncementAction, deleteVacationAction, saveAnnouncementAction } from "./actions";

const HIDE = { manual: "يدويًا فقط", vacation_end: "تلقائيًا بعد نهاية الإجازة", return_day: "تلقائيًا عند حلول أول يوم عمل مفتوح بعد الإجازة" } as const;

function toLocalInput(d: Date | null) {
  if (!d) return "";
  return new Date(d.getTime() + tzOffsetMinutes(d) * 60000).toISOString().slice(0, 16);
}

export default async function Vacations() {
  await requireUser("vacations.manage");
  const today = riyadhDay();
  const [vacations, anns] = await Promise.all([
    db.selectFrom("vacations").selectAll().where("end_date", ">=", today).orderBy("start_date").execute(),
    db.selectFrom("announcements").selectAll().orderBy("updated_at", "desc").execute(),
  ]);
  const returnDays = await Promise.all(vacations.map((v) => nextOpenDayAfter(v.end_date)));

  const annForm = (a?: (typeof anns)[number]) => (
    <ActionForm action={saveAnnouncementAction}>
      {a && <input type="hidden" name="id" value={a.id} />}
      <div className="field"><label>العنوان</label><input name="title" defaultValue={a?.title} maxLength={120} required /></div>
      <div className="field"><label>نص الإعلان</label><textarea name="body" defaultValue={a?.body} maxLength={1000} required /></div>
      <details><summary className="small">النسخة الإنجليزية (لمن يتصفح بالإنجليزية — اختياري)</summary>
        <div dir="ltr" lang="en">
          <div className="field"><label>Title</label><input name="titleEn" defaultValue={a?.title_en ?? ""} maxLength={120} /></div>
          <div className="field"><label>Text</label><textarea name="bodyEn" defaultValue={a?.body_en ?? ""} maxLength={1000} /></div>
        </div>
      </details>
      <div className="filters">
        <div className="field"><label>مرتبط بإجازة</label><select name="vacationId" defaultValue={a?.vacation_id ?? ""}><option value="">— لا —</option>
          {vacations.map((v) => <option key={v.id} value={v.id}>{v.title} ({v.start_date} → {v.end_date})</option>)}</select></div>
        <div className="field"><label>يظهر من</label><input type="datetime-local" name="showFrom" defaultValue={toLocalInput(a?.show_from ?? null)} /></div>
        <div className="field"><label>يختفي في</label><input type="datetime-local" name="showUntil" defaultValue={toLocalInput(a?.show_until ?? null)} /></div>
        <div className="field"><label>الإخفاء</label><select name="hideMode" defaultValue={a?.hide_mode ?? "return_day"}>
          {Object.entries(HIDE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
      </div>
      <div className="field"><label className="checkbox"><input type="checkbox" name="isVisible" value="1" defaultChecked={a?.is_visible ?? true} /> ظاهر للعملاء</label></div>
      <p className="small muted">عند ربطه بإجازة يُضاف تلقائيًا تاريخ أول يوم عمل مفتوح فعليًا بعدها، أو «سيُعلن عن موعد استئناف العمل» إن لم يُفتح يوم بعد.</p>
      <SubmitButton>{a ? "حفظ التعديل" : "إضافة الإعلان"}</SubmitButton>
    </ActionForm>
  );

  return (
    <>
      <h1>الإجازات والإعلانات</h1>
      <section className="card">
        <h2>إضافة إجازة</h2>
        <ActionForm action={createVacationAction}>
          <div className="filters">
            <div className="field"><label htmlFor="start">من تاريخ</label><input id="start" type="date" name="start" min={today} required /></div>
            <div className="field"><label htmlFor="end">إلى تاريخ (اتركه فارغًا ليوم واحد)</label><input id="end" type="date" name="end" min={today} /></div>
            <div className="field"><label htmlFor="title">الوصف</label><input id="title" name="title" placeholder="إجازة" maxLength={100} /></div>
          </div>
          <details><summary>إضافة إعلان للعملاء مع الإجازة</summary>
            <div className="field"><label className="checkbox"><input type="checkbox" name="withAnnouncement" value="1" /> إنشاء إعلان</label></div>
            <div className="field"><label>عنوان الإعلان</label><input name="annTitle" defaultValue="إجازة" maxLength={120} /></div>
            <div className="field"><label>نص الإعلان</label><textarea name="annBody" defaultValue="نعتذر عن استقبال الحجوزات خلال فترة الإجازة." maxLength={1000} /></div>
            <div className="field"><label>الإخفاء</label><select name="hideMode" defaultValue="return_day">{Object.entries(HIDE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          </details>
          <SubmitButton>إضافة الإجازة</SubmitButton>
        </ActionForm>
      </section>

      <section className="card">
        <h2>الإجازات الحالية والقادمة</h2>
        {vacations.length === 0 ? <p className="muted">لا توجد إجازات.</p> : (
          <ul className="stack" style={{ listStyle: "none", padding: 0 }}>{vacations.map((v, i) => (
            <li key={v.id} className="spread">
              <div><strong>{v.title}</strong>: {formatDayAr(v.start_date)} → {formatDayAr(v.end_date)}<br />
                <span className="small">أول يوم عمل مفتوح بعدها: {returnDays[i] ? formatDayAr(returnDays[i]!) : "لم يُفتح يوم بعد — سيظهر للعميل «سيُعلن عن موعد استئناف العمل»"}</span></div>
              <ActionForm action={deleteVacationAction}><input type="hidden" name="id" value={v.id} /><SubmitButton className="btn btn-secondary btn-sm" confirm="حذف هذه الإجازة؟">حذف</SubmitButton></ActionForm>
            </li>
          ))}</ul>
        )}
      </section>

      <section className="card">
        <h2>الإعلانات</h2>
        {anns.map((a) => (
          <details key={a.id} className="card">
            <summary>{a.title} {a.is_visible ? <span className="badge badge-success">ظاهر</span> : <span className="badge">مخفي</span>}</summary>
            {annForm(a)}
            <ActionForm action={deleteAnnouncementAction}><input type="hidden" name="id" value={a.id} /><SubmitButton className="btn btn-danger btn-sm" confirm="حذف الإعلان؟">حذف الإعلان</SubmitButton></ActionForm>
          </details>
        ))}
        <details className="card"><summary>إعلان جديد</summary>{annForm()}</details>
      </section>
    </>
  );
}
