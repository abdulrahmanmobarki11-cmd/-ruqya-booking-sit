import Link from "next/link";
import { Announcements } from "@/components/Announcements";
import { Prose } from "@/components/Prose";
import { getPublicContent } from "@/lib/content";
import { getCalendar } from "@/lib/booking/availability";
import { getSetting } from "@/lib/settings";
import { formatDayAr, formatSar, formatTimeAr } from "@/lib/time";

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const sp = await searchParams;
  const { content, isPreview } = await getPublicContent(sp.preview);
  const [booking, { nearest }] = await Promise.all([getSetting("booking"), getCalendar()]);
  return (
    <div className="narrow" style={{ margin: "0 auto" }}>
      {isPreview && <div className="alert alert-info">وضع المعاينة: تعرض هذه الصفحة المسودة غير المنشورة.</div>}
      <Announcements />
      <section className="card hero">
        <h1>{content.serviceName}</h1>
        <p>{content.intro}</p>
        <div className="row" style={{ marginBottom: 16 }}>
          <span className="price-tag">{formatSar(booking.priceHalalas)} <span className="small">للجلسة الفردية</span></span>
          <span className="badge">مدة الجلسة 10 دقائق</span>
        </div>
        {nearest ? (
          <div className="nearest">
            <div className="small muted">أقرب موعد متاح</div>
            <div className="nearest-day">{formatDayAr(nearest.day)}</div>
            <div className="nearest-time">{formatTimeAr(new Date(nearest.start))}</div>
            <Link href="/book" className="btn btn-block">احجز الآن</Link>
          </div>
        ) : (
          <>
            <div className="alert alert-info">لا توجد مواعيد متاحة حاليًا. تابعنا قريبًا.</div>
            <Link href="/book" className="btn btn-secondary btn-block">عرض التقويم</Link>
          </>
        )}
      </section>
      {content.attendanceNotes && (
        <section className="card">
          <h2>تعليمات الحضور</h2>
          <p style={{ whiteSpace: "pre-line", margin: 0 }}>{content.attendanceNotes}</p>
        </section>
      )}
      <section className="card">
        <h2>طريقة الحجز</h2>
        <Prose text={content.howItWorks} />
        <p className="small muted" style={{ margin: 0 }}>
          قبل الدفع يُرجى قراءة <Link href="/policy">سياسة الحجز والتأجيل والاسترداد</Link> و<Link href="/privacy">سياسة الخصوصية</Link>.
        </p>
      </section>
    </div>
  );
}
