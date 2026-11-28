import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "تعذر إتمام الدفع", robots: { index: false } };

const REASONS: Record<string, string> = {
  hold_expired: "انتهت مهلة إتمام الدفع، فأُعيد الموعد إلى المواعيد المتاحة.",
  payment_failed: "لم تكتمل عملية الدفع أو رُفضت من البنك.",
  payment_init_failed: "تعذر الاتصال ببوابة الدفع.",
};

export default async function Failed({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const reason = (await searchParams).reason ?? "payment_failed";
  return (
    <div className="card narrow" style={{ margin: "0 auto" }}>
      <h1>تعذر إتمام الدفع</h1>
      <div className="alert alert-danger">{REASONS[reason] ?? REASONS.payment_failed}</div>
      <p>لم يُخصم أي مبلغ مقابل حجز مؤكد. يمكنك المحاولة مرة أخرى واختيار موعد متاح.</p>
      <p className="small muted">إن ظهر خصم في حسابك، تواصل معنا واذكر وقت المحاولة، وسنراجعه مع بوابة الدفع.</p>
      <div className="row">
        <Link className="btn" href="/book">حاول مرة أخرى</Link>
        <Link className="btn btn-secondary" href="/contact">تواصل معنا</Link>
      </div>
    </div>
  );
}
