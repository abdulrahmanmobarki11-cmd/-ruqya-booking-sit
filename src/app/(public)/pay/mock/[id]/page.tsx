import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { appUrl } from "@/lib/env";
import { getProvider } from "@/lib/payments";
import { signMock } from "@/lib/payments/mock";
import { formatSar } from "@/lib/time";

export const metadata: Metadata = { title: "صفحة دفع تجريبية", robots: { index: false } };
export const dynamic = "force-dynamic";

async function simulate(formData: FormData) {
  "use server";
  getProvider("mock"); // يرفض في الإنتاج
  const id = String(formData.get("id"));
  const outcome = formData.get("outcome") === "paid" ? "paid" : "failed";
  const inv = await db.updateTable("mock_provider_invoices").set({ status: outcome })
    .where("id", "=", id).where("status", "=", "initiated").returning(["metadata"]).executeTakeFirst();
  const row = inv ?? (await db.selectFrom("mock_provider_invoices").select("metadata").where("id", "=", id).executeTakeFirst());
  if (!row) notFound();
  if (inv) {
    // يرسل المزوّد التجريبي إشعارًا موقّعًا إلى مسار الـ webhook كما تفعل البوابات الحقيقية.
    const body = JSON.stringify({ id: `evt_${id}_${outcome}`, type: outcome === "paid" ? "payment_paid" : "payment_failed", invoice_id: id });
    try {
      await fetch(`${appUrl()}/api/payments/webhook/mock`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-mock-signature": signMock(body) }, body, cache: "no-store",
      });
    } catch (e) { console.error("mock webhook delivery failed (status page will reconcile):", (e as Error).message); }
  }
  redirect((row.metadata as { return_url: string }).return_url);
}

export default async function MockPay({ params }: { params: Promise<{ id: string }> }) {
  getProvider("mock");
  const { id } = await params;
  const inv = await db.selectFrom("mock_provider_invoices").selectAll().where("id", "=", id).executeTakeFirst();
  if (!inv) notFound();
  const meta = inv.metadata as { reference: string; return_url: string };
  return (
    <div className="card narrow" style={{ margin: "0 auto" }}>
      <div className="alert alert-warning"><strong>بيئة تجريبية:</strong> هذه صفحة محاكاة لبوابة الدفع لأغراض التطوير. لا تُدخل أي بيانات بطاقة، ولا يُخصم أي مبلغ.</div>
      <h1>دفع تجريبي</h1>
      <p>رقم الحجز: <strong dir="ltr">{meta.reference}</strong> — المبلغ: <strong>{formatSar(inv.amount_halalas)}</strong></p>
      {inv.status !== "initiated" ? (
        <p>تمت معالجة هذه العملية مسبقًا ({inv.status}). <a href={meta.return_url}>العودة إلى الموقع</a></p>
      ) : (
        <form action={simulate} className="row">
          <input type="hidden" name="id" value={id} />
          <button className="btn" name="outcome" value="paid">محاكاة دفع ناجح</button>
          <button className="btn btn-danger" name="outcome" value="failed">محاكاة فشل الدفع</button>
        </form>
      )}
    </div>
  );
}
