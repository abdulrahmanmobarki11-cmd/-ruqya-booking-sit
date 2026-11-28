import { requireUser } from "@/lib/auth/session";
import { rangeStats } from "@/lib/coordinator/stats";
import { getSetting } from "@/lib/settings";
import { addDays, formatDayShortAr, formatSar, isValidDay, riyadhDay, weekday } from "@/lib/time";

function pct(x: number | null) { return x === null ? "غير متاح" : `${Math.round(x * 100)}%`; }

export default async function Reports({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string }> }) {
  const user = await requireUser("reports.view");
  const sp = await searchParams;
  const today = riyadhDay();
  let from = today.slice(0, 8) + "01", to = today;
  if (sp.range === "week") { from = addDays(today, -weekday(today)); to = addDays(from, 6); }
  if (sp.range === "last30") { from = addDays(today, -29); to = today; }
  if (sp.range === "custom" && sp.from && sp.to && isValidDay(sp.from) && isValidDay(sp.to) && sp.from <= sp.to) { from = sp.from; to = sp.to; }
  const [s, cfg] = await Promise.all([rangeStats(from, to), getSetting("schedule")]);
  const maxP = Math.max(1, ...Object.values(s.byPeriod));
  const showMoney = user.permissions.has("payments.view");
  const futureIncluded = to > today;

  return (
    <>
      <h1>التقارير</h1>
      <form className="card filters" method="get">
        <div className="field"><label htmlFor="range">الفترة</label>
          <select id="range" name="range" defaultValue={sp.range ?? "month"}><option value="month">هذا الشهر</option><option value="week">هذا الأسبوع</option><option value="last30">آخر 30 يومًا</option><option value="custom">مخصص</option></select></div>
        <div className="field"><label htmlFor="from">من</label><input id="from" type="date" name="from" defaultValue={from} /></div>
        <div className="field"><label htmlFor="to">إلى</label><input id="to" type="date" name="to" defaultValue={to} /></div>
        <button className="btn">عرض</button>
        <a className="btn btn-secondary" href={`/api/admin/export/report?from=${from}&to=${to}`}>تصدير CSV</a>
      </form>
      <p className="muted">من {formatDayShortAr(from)} إلى {formatDayShortAr(to)} (الحجوزات التجريبية مستبعدة). الحجوزات حسب تاريخ الموعد، والمبالغ حسب تاريخ الدفع.</p>
      {(s.sampleNote || futureIncluded || s.openDays === 0) && (
        <div className="alert alert-info small">
          {s.openDays === 0 && <div>لا توجد أيام مفتوحة في هذه الفترة، لذا لا يمكن حساب نسبة الإشغال.</div>}
          {futureIncluded && <div>الفترة تتضمن أيامًا قادمة؛ الأرقام تعكس الحجوزات حتى الآن وليست نهائية.</div>}
          {s.sampleNote && <div>{s.sampleNote}</div>}
        </div>
      )}
      <div className="stats">
        <div className="stat"><div className="v">{s.bookings}</div><div className="k">حجوزات (مؤكدة ونحوها)</div></div>
        <div className="stat"><div className="v">{pct(s.occupancy)}</div><div className="k">نسبة الإشغال ({s.bookings}/{s.capacity} في {s.openDays} يومًا مفتوحًا)</div></div>
        <div className="stat"><div className="v">{s.completed}</div><div className="k">مكتملة (حضروا)</div></div>
        <div className="stat"><div className="v">{s.newPatients}</div><div className="k">عملاء جدد (أول زيارة)</div></div>
        <div className="stat"><div className="v">{s.returningPatients}</div><div className="k">عملاء كرروا الزيارة</div></div>
        {showMoney && <div className="stat"><div className="v">{formatSar(s.discountTotalHalalas)}</div><div className="k">إجمالي الخصومات ({s.discountedBookings} حجز)</div></div>}
        <div className="stat"><div className="v">{s.noShows}</div><div className="k">عدم حضور</div></div>
        <div className="stat"><div className="v">{s.cancelled}</div><div className="k">إلغاءات</div></div>
        <div className="stat"><div className="v">{s.rescheduleRequests}</div><div className="k">طلبات تأجيل قائمة</div></div>
        <div className="stat"><div className="v">{s.abandoned}</div><div className="k">محاولات حجز لم يكتمل دفعها</div></div>
        {showMoney && <div className="stat"><div className="v">{formatSar(s.paidTotalHalalas)}</div><div className="k">إجمالي المدفوع</div></div>}
        {showMoney && <div className="stat"><div className="v">{formatSar(s.refundedTotalHalalas)}</div><div className="k">إجمالي المسترد</div></div>}
        <div className="stat"><div className="v">{pct(s.paymentFailureRate)}</div><div className="k">نسبة الدفعات غير المكتملة ({s.paymentFailures}/{s.paymentAttempts})</div></div>
      </div>
      <section className="card">
        <h2>أكثر الفترات طلبًا</h2>
        {[...cfg.periods, ...(s.byPeriod.ramadan ? [{ key: "ramadan", label: cfg.ramadan.label }] : [])].map((p) => (
          <div key={p.key} style={{ marginBottom: 10 }}>
            <div className="spread small"><span>{p.label}</span><span>{s.byPeriod[p.key] ?? 0}</span></div>
            <div className="bar" role="img" aria-label={`${p.label}: ${s.byPeriod[p.key] ?? 0}`}><span style={{ width: `${((s.byPeriod[p.key] ?? 0) / maxP) * 100}%` }} /></div>
          </div>
        ))}
        <p className="small muted">ملاحظة: سعة الفترات مختلفة (4/6/16، وليالي رمضان فترة واحدة)، فالعدد الأعلى لا يعني بالضرورة طلبًا نسبيًا أعلى.</p>
      </section>
      <section className="card">
        <h2>الحجوزات حسب اليوم</h2>
        <div className="table-wrap"><table className="data"><thead><tr><th>اليوم</th><th>الحجوزات</th></tr></thead><tbody>
          {Object.entries(s.byDay).sort().map(([d, n]) => <tr key={d}><td>{formatDayShortAr(d)}</td><td>{n}</td></tr>)}
          {Object.keys(s.byDay).length === 0 && <tr><td colSpan={2} className="muted">لا توجد بيانات.</td></tr>}
        </tbody></table></div>
      </section>
    </>
  );
}
