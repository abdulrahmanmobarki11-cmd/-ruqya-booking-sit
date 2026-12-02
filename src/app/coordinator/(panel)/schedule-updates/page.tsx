import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { ensureWeeklyNotices } from "@/lib/schedule/notices";
import type { WeekDay } from "@/lib/schedule/weekly";
import { waLink } from "@/lib/notifications/templates";
import { getSetting } from "@/lib/settings";
import { formatDayAr, formatMinutesAr, formatWhenAr, weekday } from "@/lib/time";
import { markNoticeReadAction, refreshNoticesAction } from "./actions";

function Cell({ v, was, day }: { v: number | null; was: number | null | undefined; day: string }) {
  if (v == null) return <td>—</td>;
  const changed = was != null && was !== v;
  return <td style={changed ? { fontWeight: 700, color: "var(--accent)" } : undefined}>{formatMinutesAr(v, day)}{changed && <span className="small"> (كان {formatMinutesAr(was, day)})</span>}</td>;
}

/** تحديثات المواقيت الأسبوعية: كل أسبوع يُقارَن بالذي قبله ويُشعَر المنسق بكل تغيير. */
export default async function ScheduleUpdates() {
  await requireUser("calendar.manage");
  await ensureWeeklyNotices(); // يضمن وجود ملخص الأسبوع الحالي والقادم حتى لو لم تعمل المهام الدورية
  const [recent, contact] = await Promise.all([
    db.selectFrom("schedule_notices").selectAll().orderBy("week_start", "desc").limit(8).execute(),
    getSetting("contact"),
  ]);
  // غير المقروء أولًا، ثم الأقرب زمنًا
  const notices = [...recent].sort((a, b) => Number(Boolean(a.read_at)) - Number(Boolean(b.read_at)) || a.week_start.localeCompare(b.week_start));
  return (
    <>
      <div className="spread">
        <h1>تحديثات المواقيت</h1>
        <ActionForm action={refreshNoticesAction}><SubmitButton className="btn btn-secondary btn-sm">إعادة الحساب الآن</SubmitButton></ActionForm>
      </div>
      <div className="alert alert-info small">
        المواعيد تُحسب تلقائيًا لكل يوم من مواقيت أذان تقويم أم القرى، فلا تحتاج تحديثًا يدويًا.
        كل أسبوع يُعدّ النظام ملخصًا يقارن الأسبوع بالذي قبله، ويُشعرك هنا وفي الرئيسية بكل تغيير في الأذان أو بداية الفترات أو وقت انتهاء آخر حالة،
        وعبر واتساب آليًا متى فُعّلت الخدمة. يُعاد بناء الملخص أيضًا عند تعديل إعدادات الجدول.
      </div>
      {notices.map((n) => {
        const d = n.details as { days: WeekDay[]; prevDays: WeekDay[] };
        const keys = [...new Set(d.days.flatMap((x) => x.periods.map((p) => p.key)))];
        const labels = Object.fromEntries(d.days.flatMap((x) => x.periods.map((p) => [p.key, p.label])));
        return (
          <section key={n.id} className="card" style={!n.read_at ? { borderColor: "var(--accent)" } : undefined}>
            <div className="spread">
              <h2 style={{ margin: 0 }}>{n.summary.split("\n")[0]}</h2>
              <div className="row">
                {n.has_changes ? <span className="badge badge-warning">فيه تغيير</span> : <span className="badge badge-success">بلا تغيير</span>}
                {n.read_at ? <span className="badge">اطُّلع عليه</span> : <span className="badge badge-danger">جديد</span>}
              </div>
            </div>
            <ul style={{ marginTop: 8 }}>{n.summary.split("\n").slice(1).map((l) => <li key={l}>{l.replace(/^•\s*/, "")}</li>)}</ul>
            <div className="table-wrap"><table className="data">
              <thead><tr><th>اليوم</th><th>أذان العصر</th><th>أذان المغرب</th><th>أذان العشاء</th>{keys.map((k) => <th key={k}>أول حالة: {labels[k]}</th>)}<th>آخر حالة تنتهي</th><th>العدد</th></tr></thead>
              <tbody>{d.days.map((x) => {
                const p = d.prevDays.find((y) => weekday(y.day) === weekday(x.day));
                return (
                  <tr key={x.day}>
                    <td>{formatDayAr(x.day)}{x.ramadan && <span className="badge badge-info"> رمضان</span>}</td>
                    <Cell v={x.prayers.asr} was={p?.prayers.asr} day={x.day} />
                    <Cell v={x.prayers.maghrib} was={p?.prayers.maghrib} day={x.day} />
                    <Cell v={x.prayers.isha} was={p?.prayers.isha} day={x.day} />
                    {keys.map((k) => <Cell key={k} v={x.periods.find((q) => q.key === k)?.first ?? null} was={p?.periods.find((q) => q.key === k)?.first} day={x.day} />)}
                    <Cell v={x.lastEnd} was={p?.lastEnd} day={x.day} />
                    <td>{x.total}</td>
                  </tr>
                );
              })}</tbody>
            </table></div>
            <div className="row" style={{ marginTop: 10 }}>
              {!n.read_at && <ActionForm action={markNoticeReadAction}><input type="hidden" name="id" value={n.id} /><SubmitButton className="btn btn-sm">تم الاطلاع</SubmitButton></ActionForm>}
              {contact.coordinatorWhatsapp && <a className="btn btn-wa btn-sm" href={waLink(contact.coordinatorWhatsapp, n.summary)} target="_blank" rel="noopener noreferrer">إرسال الملخص إلى واتساب المنسق</a>}
              <span className="small muted">أُعدّ {formatWhenAr(n.created_at)}</span>
            </div>
          </section>
        );
      })}
    </>
  );
}
