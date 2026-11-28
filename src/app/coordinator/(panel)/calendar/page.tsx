import Link from "next/link";
import { isNonBookingDay } from "@/lib/support-hours";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { getDaySlots } from "@/lib/booking/availability";
import { SLOT_OCCUPYING } from "@/lib/booking/statuses";
import { getSetting } from "@/lib/settings";
import { PRAYER_LABELS } from "@/lib/schedule/types";
import { addDays, formatDayAr, formatHijriAr, formatMinutesAr, formatTimeAr, isValidDay, riyadhDay, weekday, WEEKDAYS_AR } from "@/lib/time";
import { closePeriodAction, closeSlotAction, reopenClosureAction, setDaysOpenAction } from "./actions";

const SLOT_STATE = { available: ["متاح", "badge-success"], booked: ["محجوز", "badge-info"], held: ["محجوز مؤقتًا", "badge-warning"], closed: ["مغلق إداريًا", "badge-danger"], past: ["فات وقته", ""] } as const;

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  await requireUser("calendar.manage");
  const sp = await searchParams;
  const today = riyadhDay();
  const cfg = await getSetting("schedule");
  const end = addDays(today, 59);
  const [open, vac, counts] = await Promise.all([
    db.selectFrom("open_days").select("day").where("day", ">=", today).where("day", "<=", end).execute(),
    db.selectFrom("vacations").select(["start_date", "end_date", "title"]).where("end_date", ">=", today).execute(),
    db.selectFrom("bookings").select(["day", (eb) => eb.fn.countAll<string>().as("n")]).where("day", ">=", today).where("status", "in", SLOT_OCCUPYING).groupBy("day").execute(),
  ]);
  const openSet = new Set(open.map((o) => o.day));
  const countMap = new Map(counts.map((c) => [c.day, Number(c.n)]));
  const days: string[] = [];
  for (let d = today; d <= end; d = addDays(d, 1)) days.push(d);

  const previewDay = sp.date && isValidDay(sp.date) ? sp.date : today;
  const preview = await getDaySlots(previewDay, { cfg });
  const { schedule } = preview;

  return (
    <>
      <h1>التقويم وفتح الأيام</h1>
      <div className="alert alert-info small">
        لا تُفتح أيام العمل تلقائيًا. اختر الأيام التي تريد فتحها للحجز. الأيام غير المفتوحة تظهر للعميل بحالة «إجازة».
        أيام العمل المعتادة: {cfg.workWeekdays.map((w) => WEEKDAYS_AR[w]).join("، ")}.
      </div>

      <section className="card">
        <h2>الأيام القادمة (60 يومًا)</h2>
        <ActionForm action={setDaysOpenAction}>
          <div className="table-wrap" style={{ maxHeight: 460 }}>
            <table className="data">
              <thead><tr><th>اختيار</th><th>اليوم</th><th>الحالة</th><th>الحجوزات</th><th>معاينة</th></tr></thead>
              <tbody>
                {days.map((d) => {
                  const isWork = cfg.workWeekdays.includes(weekday(d));
                  const v = vac.find((x) => d >= x.start_date && d <= x.end_date);
                  const isOpen = openSet.has(d);
                  const inquiryOnly = isNonBookingDay(d);
                  return (
                    <tr key={d}>
                      <td>{inquiryOnly ? "—" : <input type="checkbox" name="day" value={d} aria-label={`اختيار ${formatDayAr(d)}`} />}</td>
                      <td>{formatDayAr(d)}{!isWork && <span className="small muted"> (خارج أيام العمل المعتادة)</span>}</td>
                      <td>{inquiryOnly ? <span className="badge">استفسارات واتساب فقط — لا حجوزات</span> : v ? <span className="badge badge-warning">إجازة: {v.title}</span> : isOpen ? <span className="badge badge-success">مفتوح</span> : <span className="badge">غير مفتوح</span>}</td>
                      <td>{countMap.get(d) ?? 0}</td>
                      <td><Link href={`/coordinator/calendar?date=${d}#preview`}>عرض</Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn" name="mode" value="open">فتح الأيام المحددة للحجز</button>
            <button className="btn btn-secondary" name="mode" value="close">إغلاق الأيام المحددة</button>
          </div>
        </ActionForm>
      </section>

      <section className="card" id="preview">
        <div className="spread">
          <h2>معاينة جدول يوم</h2>
          <form method="get" className="row"><input type="date" name="date" defaultValue={previewDay} aria-label="التاريخ" /><button className="btn btn-sm">عرض</button></form>
        </div>
        <p><strong>{formatDayAr(previewDay)}</strong> — {formatHijriAr(previewDay)}{schedule.ramadanSchedule ? " — ليلة رمضان: جدول «بعد التراويح» حتى " + cfg.ramadan.endTime + " ليلًا" : schedule.isRamadan ? " (رمضان: العشاء بعد المغرب بساعتين)" : ""} · المدينة: {cfg.city.name}</p>
        {schedule.warnings.length > 0 && (
          <div className="alert alert-warning"><strong>تنبيه: تعذّر توفير العدد المطلوب في هذا اليوم.</strong>
            <ul style={{ margin: "6px 0 0" }}>{schedule.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
            <div className="small">المتاح فعليًا: {schedule.slots.length} من {cfg.dailyLimit}. لم يُمدَّد الوقت تلقائيًا؛ عدّل الفترات أو هوامش الصلاة من «إعدادات الجدول» إن رغبت.</div>
          </div>
        )}
        <div className="grid-2">
          <div>
            <h3>مواقيت الصلاة (أم القرى)</h3>
            <ul>{(["asr", "maghrib", "isha"] as const).map((p) => <li key={p}>{PRAYER_LABELS[p]}: {formatMinutesAr(schedule.prayers[p], previewDay)}</li>)}</ul>
            <h3>الأوقات المحجوبة</h3>
            <ul>{schedule.blocks.map((b) => <li key={b.label + b.start}>{b.label}: {formatMinutesAr(b.start, previewDay)} – {formatMinutesAr(b.end, previewDay)}</li>)}</ul>
          </div>
          <div>
            <h3>الفترات</h3>
            <ul>{schedule.periods.map((p) => <li key={p.key}>{p.label}: {p.generated}/{p.capacity} — {formatMinutesAr(p.start, previewDay)} إلى {formatMinutesAr(p.end, previewDay)}</li>)}</ul>
            {!schedule.ramadanSchedule && <p className="small muted">نافذة العمل: {formatMinutesAr(Number(cfg.windowStart.split(":")[0]) * 60 + Number(cfg.windowStart.split(":")[1]), previewDay)} – {formatMinutesAr(Number(cfg.windowEnd.split(":")[0]) * 60 + Number(cfg.windowEnd.split(":")[1]), previewDay)}</p>}
          </div>
        </div>

        {schedule.periods.map((p) => {
          const ps = preview.slots.filter((s) => s.periodKey === p.key);
          const closure = preview.closures.find((c) => c.kind === "period" && c.period_key === p.key);
          return (
            <div key={p.key} className="period">
              <div className="spread">
                <h3>{p.label}</h3>
                {closure ? (
                  <ActionForm action={reopenClosureAction} className="row"><input type="hidden" name="id" value={closure.id} /><span className="small">مغلقة: {closure.reason}</span><SubmitButton className="btn btn-secondary btn-sm">إعادة فتح الفترة</SubmitButton></ActionForm>
                ) : (
                  <ActionForm action={closePeriodAction} className="row">
                    <input type="hidden" name="day" value={previewDay} /><input type="hidden" name="periodKey" value={p.key} />
                    <input name="reason" placeholder="سبب الإغلاق" style={{ maxWidth: 180, minHeight: 36 }} />
                    <SubmitButton className="btn btn-secondary btn-sm">إغلاق الفترة</SubmitButton>
                  </ActionForm>
                )}
              </div>
              {ps.length === 0 ? <p className="small muted">لا مواعيد.</p> : (
                <div className="table-wrap"><table className="data"><tbody>
                  {ps.map((s) => {
                    const sc = preview.closures.find((c) => c.kind === "slot" && c.slot_start && new Date(c.slot_start).toISOString() === s.start);
                    return (
                      <tr key={s.start}>
                        <td>{formatTimeAr(new Date(s.start))}</td>
                        <td><span className={`badge ${SLOT_STATE[s.state][1]}`}>{SLOT_STATE[s.state][0]}</span></td>
                        <td>
                          {sc ? (
                            <ActionForm action={reopenClosureAction}><input type="hidden" name="id" value={sc.id} /><SubmitButton className="btn btn-secondary btn-sm">فتح</SubmitButton></ActionForm>
                          ) : s.state === "available" ? (
                            <ActionForm action={closeSlotAction}><input type="hidden" name="day" value={previewDay} /><input type="hidden" name="slot" value={s.start} /><SubmitButton className="btn btn-secondary btn-sm">إغلاق</SubmitButton></ActionForm>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody></table></div>
              )}
            </div>
          );
        })}
      </section>
    </>
  );
}
