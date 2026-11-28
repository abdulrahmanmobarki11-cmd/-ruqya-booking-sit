import Link from "next/link";
import { Announcements } from "@/components/Announcements";
import { Prose } from "@/components/Prose";
import { getPublicContent } from "@/lib/content";
import { getSetting } from "@/lib/settings";
import { formatSar } from "@/lib/time";

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const sp = await searchParams;
  const { content, isPreview } = await getPublicContent(sp.preview);
  const booking = await getSetting("booking");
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
        <Link href="/book" className="btn btn-block">احجز موعدك الآن</Link>
      </section>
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
