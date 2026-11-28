import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "تعذر إتمام الدفع", robots: { index: false } };

const REASONS: Record<string, string> = {
  hold_expired: "انتهت مهلة إتمام الدفع، فأُعيد الموعد إلى المواعيد المتاحة.",
  payment_failed: "لم تكتمل عملية الدفع أو رُفضت من البنك.",
  payment_init_failed: "تعذر الاتصال ببوابة الدفع.",
  unpaid_deadline: "أُلغي الموعد لعدم السداد في الوقت المحدد، وأصبح متاحًا لغيرك.",
};

export default async function Failed({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const reason = (await searchParams).reason ?? "payment_failed";
  return (
    <div className="card narrow" style={{ margin: "0 auto" }}>
      <h1>{reason === "unpaid_deadline" ? "أُلغي الموعد" : "تعذر إتمام الدفع"}</h1>
      <div className="alert alert-danger">{REASONS[reason] ?? REASONS.payment_failed}</div>
      <p>يمكنك الحجز مرة أخرى حسب المواعيد المتوفرة.</p>
      <p className="small muted">إن ظهر خصم في حسابك، تواصل معنا واذكر وقت المحاولة، وسنراجعه مع بوابة الدفع.</p>
      <div className="row">
        <Link className="btn" href="/book">احجز مرة أخرى</Link>
        <Link className="btn btn-secondary" href="/contact">تواصل معنا</Link>
      </div>
    </div>
  );
}
