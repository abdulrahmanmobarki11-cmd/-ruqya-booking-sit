import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { ensureWeeklyNotices } from "@/lib/schedule/notices";
import { daySummary, pendingCounts, rangeStats, upcomingOpenness } from "@/lib/coordinator/stats";
import { BOOKING_STATUS_AR } from "@/lib/booking/statuses";
import { getSetting } from "@/lib/settings";
import { bookingReadiness } from "@/lib/readiness";
import { addDays, formatDayAr, formatDayShortAr, formatSar, formatTimeAr, riyadhDay } from "@/lib/time";

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser("dashboard.view");
  const sp = await searchParams;
  const today = riyadhDay();
  const canSeePeople = user.permissions.has("bookings.view");
  const readiness = await bookingReadiness({ fresh: true });
  const [todaySum, pend, month, openness] = await Promise.all([
    daySummary(today), pendingCounts(), rangeStats(today.slice(0, 8) + "01", today), upcomingOpenness(14),
  ]);
  const todayList = canSeePeople
    ? await db.selectFrom("bookings").select(["id", "reference", "customer_name", "slot_start", "status", "payment_status"])
        .where("day", "=", today).where("status", "!=", "cancelled").orderBy("slot_start").execute()
    : [];
  const contact = await getSetting("contact");
  await ensureWeeklyNotices(); // ملخص المواقيت الأسبوعي حتى لو لم تعمل المهام الدورية
  const unreadNotices = await db.selectFrom("schedule_notices").select(["id", "summary", "has_changes"]).where("read_at", "is", null).orderBy("week_start").execute();
  const upcoming = await db.selectFrom("bookings").select(["day", (eb) => eb.fn.countAll<string>().as("n")])
    .where("day", ">", today).where("day", "<=", addDays(today, 14)).where("status", "in", ["confirmed", "reschedule_requested", "refund_requested"])
    .groupBy("day").orderBy("day").execute();

  return (
    <>
      {sp.denied && <div className="alert alert-danger">ليست لديك صلاحية للوصول إلى تلك الصفحة.</div>}
      <h1>الرئيسية</h1>
      {!readiness.ready && (
        <section className="card" style={{ borderColor: "var(--warning)" }} aria-labelledby="ready-title">
          <h2 id="ready-title">جاهزية استقبال الحجوزات الحقيقية</h2>
          <p className="small">{readiness.enforced
            ? "الحجز عبر الموقع معطّل الآن، والموقع يعمل كصفحة تعريفية حتى تكتمل البنود التالية:"
            : "بيئة تطوير: الحجز يعمل، لكن هذه البنود مطلوبة قبل النشر للعامة:"}</p>
          <ul style={{ listStyle: "none", paddingInlineStart: 0 }}>
            {readiness.checks.map((c) => (
              <li key={c.key} style={{ marginBottom: 6 }}>
                <span className={`badge ${c.ok ? "badge-success" : "badge-danger"}`}>{c.ok ? "جاهز" : "ناقص"}</span> {c.label}
                {!c.ok && <div className="small muted">{c.fix}</div>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="muted">{formatDayAr(today)}</p>

      {!contact.coordinatorWhatsapp && (
        <div className="alert alert-warning" role="alert">
          <strong>رقم واتساب خدمة العملاء غير مضبوط.</strong> لا يظهر للعملاء زر التواصل عبر واتساب حتى تضيفه من{" "}
          <Link href="/coordinator/schedule">إعدادات الجدول والسعر ← بيانات التواصل</Link>.
        </div>
      )}
      {unreadNotices.length > 0 && (
        <section className="alert alert-pref">
          <strong>تحديث مواقيت الأسبوع ({unreadNotices.length})</strong>
          {unreadNotices.map((n) => <p key={n.id} style={{ whiteSpace: "pre-line", margin: "6px 0 0" }}>{n.summary}</p>)}
          <p style={{ margin: "8px 0 0" }}><Link href="/coordinator/schedule-updates">عرض التفاصيل وتعليمه كمقروء</Link></p>
        </section>
      )}
      {(pend.pendingPayment > 0 || pend.requests > 0 || pend.needsReview > 0 || openness.unopenedWorkdays.length > 0 || todaySum.warnings.length > 0) && (
        <section className="card" aria-labelledby="alerts">
          <h2 id="alerts">تنبيهات تحتاج انتباهك</h2>
          <ul>
            {pend.pendingPayment > 0 && <li><Link href="/coordinator/pending">{pend.pendingPayment} حجز بانتظار الدفع{pend.overdueUnpaid > 0 && ` (منها ${pend.overdueUnpaid} انتهت مهلتها)`}</Link></li>}
            {pend.requests > 0 && <li><Link href="/coordinator/requests">{pend.requests} طلب تأجيل/استرداد بانتظار المراجعة</Link></li>}
            {pend.needsReview > 0 && <li><Link href="/coordinator/bookings?review=1">{pend.needsReview} حجز يحتاج مراجعة (تغيّر الجدول أو دفع متأخر)</Link></li>}
            {openness.unopenedWorkdays.length > 0 && (
              <li>
                <Link href="/coordinator/calendar">أيام عمل خلال أسبوعين غير مفتوحة للحجز ({openness.unopenedWorkdays.length})</Link>:{" "}
                {openness.unopenedWorkdays.slice(0, 6).map(formatDayShortAr).join("، ")}
              </li>
            )}
            {todaySum.isOpen && todaySum.warnings.map((w) => <li key={w}>اليوم: {w}</li>)}
          </ul>
        </section>
      )}

      <div className="stats">
        <div className="stat"><div className="v">{todaySum.booked}</div><div className="k">حجوزات اليوم</div></div>
        <div className="stat"><div className="v">{todaySum.isOpen ? todaySum.available : "—"}</div><div className="k">مواعيد شاغرة اليوم{!todaySum.isOpen && " (اليوم غير مفتوح)"}</div></div>
        <div className="stat"><div className="v">{upcoming.reduce((s, u) => s + Number(u.n), 0)}</div><div className="k">حجوزات مؤكدة خلال 14 يومًا</div></div>
        {user.permissions.has("payments.view") && <div className="stat"><div className="v">{formatSar(month.paidTotalHalalas)}</div><div className="k">مدفوعات هذا الشهر</div></div>}
        <div className="stat"><div className="v">{pend.requests}</div><div className="k">طلبات بانتظار المراجعة</div></div>
        <div className="stat"><div className="v">{pend.pendingPayment}</div><div className="k">بانتظار الدفع</div></div>
      </div>

      <div className="grid-2">
        {canSeePeople && (
          <section className="card">
            <div className="spread"><h2>جدول اليوم</h2><Link className="btn btn-secondary btn-sm" href="/coordinator/today">كشف الحضور</Link></div>
            {todayList.length === 0 ? <p className="muted">لا توجد حجوزات اليوم.</p> : (
              <div className="table-wrap"><table className="data"><thead><tr><th>الوقت</th><th>الاسم</th><th>الحالة</th></tr></thead><tbody>
                {todayList.map((b) => (
                  <tr key={b.id}><td>{formatTimeAr(b.slot_start)}</td><td><Link href={`/coordinator/bookings/${b.id}`}>{b.customer_name}</Link></td><td>{BOOKING_STATUS_AR[b.status]}</td></tr>
                ))}
              </tbody></table></div>
            )}
          </section>
        )}
        <section className="card">
          <h2>الأيام القادمة</h2>
          {upcoming.length === 0 ? <p className="muted">لا توجد حجوزات مؤكدة خلال الأسبوعين القادمين.</p> : (
            <ul>{upcoming.map((u) => <li key={u.day}>{formatDayShortAr(u.day)}: {u.n} حجز</li>)}</ul>
          )}
          {openness.vacations.length > 0 && <p className="small">إجازات قادمة: {openness.vacations.map((v) => `${v.title} (${formatDayShortAr(v.start_date)} – ${formatDayShortAr(v.end_date)})`).join("، ")}</p>}
        </section>
        <section className="card">
          <h2>ملخص هذا الشهر</h2>
          <ul>
            <li>الحجوزات: {month.bookings} من سعة {month.capacity} ({month.occupancy === null ? "لا توجد أيام مفتوحة" : `${Math.round(month.occupancy * 100)}% إشغال`})</li>
            <li>عدم الحضور: {month.noShows} · طلبات تأجيل: {month.rescheduleRequests} · طلبات استرداد: {month.refundRequests}</li>
            <li>محاولات دفع غير مكتملة: {month.abandoned}</li>
            {user.permissions.has("payments.view") && <li>المسترد: {formatSar(month.refundedTotalHalalas)}</li>}
          </ul>
          {month.sampleNote && <p className="small muted">{month.sampleNote}</p>}
        </section>
      </div>
    </>
  );
}
