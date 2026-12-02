import Link from "next/link";
import { sql } from "kysely";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { Notice } from "@/components/Notice";
import { MANUAL_PROVIDER } from "@/lib/booking/service";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { PAYMENT_STATUS_AR } from "@/lib/booking/statuses";
import type { PaymentStatus } from "@/lib/db/schema";
import { integrationStatus } from "@/lib/env";
import { getSetting } from "@/lib/settings";
import { formatDateTimeAr, formatSar } from "@/lib/time";
import { reconcileAction, refundAction } from "./actions";

export default async function Payments({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; notice?: string }> }) {
  const user = await requireUser("payments.view");
  const sp = await searchParams;
  let q = db.selectFrom("payments").innerJoin("bookings", "bookings.id", "payments.booking_id")
    .select(["payments.id", "payments.provider", "payments.provider_ref", "payments.provider_payment_id", "payments.amount_halalas", "payments.refunded_halalas",
      "payments.status", "payments.method", "payments.created_at", "bookings.id as bid", "bookings.reference", "bookings.status as bstatus"])
    .orderBy("payments.created_at", "desc").limit(200);
  if (sp.q) q = q.where((eb) => eb.or([eb("bookings.reference", "ilike", `%${sp.q!.replace(/[%_]/g, "")}%`), eb("payments.provider_ref", "=", sp.q!)]));
  if (sp.status) q = q.where("payments.status", "=", sp.status as PaymentStatus);
  const rows = await q.execute();
  const approvedRefunds = await db.selectFrom("customer_requests").select("booking_id").where("type", "=", "refund").where("status", "=", "approved").execute();
  const approvedSet = new Set(approvedRefunds.map((r) => r.booking_id));
  const diag = await sql<{ rejected: string; sync_errors: string; failed: string; total: string }>`
    SELECT
      (SELECT count(*) FROM payment_events WHERE NOT authentic AND received_at > now() - interval '7 days')::text AS rejected,
      (SELECT count(*) FROM payment_events WHERE outcome = 'sync_error' AND received_at > now() - interval '7 days')::text AS sync_errors,
      (SELECT count(*) FROM payments WHERE status = 'failed' AND created_at > now() - interval '7 days')::text AS failed,
      (SELECT count(*) FROM payments WHERE created_at > now() - interval '7 days')::text AS total`.execute(db);
  const d = diag.rows[0];
  const pay = integrationStatus().payment;
  const bookingCfg = await getSetting("booking");
  const canRefund = user.permissions.has("refunds.execute");

  return (
    <>
      <h1>المدفوعات</h1>
      <Notice code={sp.notice} />
      <div className={`alert ${pay.isTestMode && bookingCfg.paymentMode === "online" ? "alert-warning" : "alert-info"}`}>
        {bookingCfg.paymentMode === "online" ? <>المزوّد الحالي: <strong>{pay.provider}</strong>{pay.isTestMode && " (وضع تجريبي — لا توجد مدفوعات حقيقية)"}{!pay.verified && " — التكامل غير معلَّم كمتحقق منه"}.</> : <>طريقة الدفع الحالية: <strong>تحويل بنكي</strong> يؤكده المنسق من صفحة «بانتظار الدفع».</>}
        لا تُخزَّن أي بيانات بطاقات؛ يظهر فقط مرجع المزوّد ونوع الوسيلة.
      </div>
      <div className="stats">
        <div className="stat"><div className="v">{d.total}</div><div className="k">محاولات دفع (7 أيام)</div></div>
        <div className="stat"><div className="v">{d.failed}</div><div className="k">فاشلة/منتهية (7 أيام)</div></div>
        <div className="stat"><div className="v">{d.rejected}</div><div className="k">إشعارات مرفوضة التوقيع</div></div>
        <div className="stat"><div className="v">{d.sync_errors}</div><div className="k">أخطاء مطابقة مع المزوّد</div></div>
      </div>
      <form className="card filters" method="get">
        <div className="field"><label htmlFor="q">رقم الحجز أو مرجع المزوّد</label><input id="q" name="q" defaultValue={sp.q} /></div>
        <div className="field"><label htmlFor="status">الحالة</label><select id="status" name="status" defaultValue={sp.status ?? ""}><option value="">الكل</option>
          {Object.entries(PAYMENT_STATUS_AR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <button className="btn">بحث</button>
      </form>
      {rows.map((p) => (
        <section className="card" key={p.id}>
          <div className="spread">
            <div><Link href={`/coordinator/bookings/${p.bid}`} dir="ltr">{p.reference}</Link> · {formatSar(p.amount_halalas)} · <span className="badge">{PAYMENT_STATUS_AR[p.status]}</span>
              {approvedSet.has(p.bid) && <> <span className="badge badge-warning">استرداد معتمد بانتظار التنفيذ</span></>}</div>
            <div className="small muted">{formatDateTimeAr(p.created_at)}</div>
          </div>
          <p className="small" style={{ margin: "6px 0" }}>المزوّد: {p.provider} · المرجع: <span dir="ltr">{p.provider_ref}</span>{p.provider_payment_id && <> · العملية: <span dir="ltr">{p.provider_payment_id}</span></>} · الوسيلة: {p.method ?? "—"} · المسترد: {formatSar(p.refunded_halalas)}</p>
          <div className="row">
            {p.provider !== MANUAL_PROVIDER && <ActionForm action={reconcileAction}><input type="hidden" name="paymentId" value={p.id} /><SubmitButton className="btn btn-secondary btn-sm">مطابقة مع المزوّد</SubmitButton></ActionForm>}
            {p.status === "pending" && p.provider === MANUAL_PROVIDER && <Link className="btn btn-sm" href={`/coordinator/bookings/${p.bid}`}>تأكيد الدفع أو الإلغاء</Link>}
          </div>
          {canRefund && ["paid", "partially_refunded"].includes(p.status) && (
            <details style={{ marginTop: 10 }}>
              <summary>تنفيذ استرداد</summary>
              <ActionForm action={refundAction}>
                <input type="hidden" name="paymentId" value={p.id} />
                <div className="filters">
                  <div className="field"><label htmlFor={`a-${p.id}`}>المبلغ (ريال)</label><input id={`a-${p.id}`} name="amount" type="number" step="0.01" min="0.01" max={(p.amount_halalas - p.refunded_halalas) / 100} defaultValue={(p.amount_halalas - p.refunded_halalas) / 100} required /></div>
                  <div className="field"><label htmlFor={`r-${p.id}`}>اكتب رقم الحجز للتأكيد</label><input id={`r-${p.id}`} name="confirmRef" dir="ltr" placeholder={p.reference} required /></div>
                  <div className="field"><label htmlFor={`n-${p.id}`}>{p.provider === MANUAL_PROVIDER ? "مرجع تحويل الاسترداد (إلزامي)" : "سبب/ملاحظة"}</label><input id={`n-${p.id}`} name="note" maxLength={300} /></div>
                </div>
                {p.provider === MANUAL_PROVIDER && <p className="small muted">التحويل البنكي: حوّل المبلغ للعميل من حسابك أولًا، ثم سجّله هنا بمرجعه.</p>}
                <SubmitButton className="btn btn-danger" confirm={p.provider === MANUAL_PROVIDER ? "تسجيل استرداد تم تحويله للعميل؟" : "سيُنفَّذ استرداد فعلي عبر بوابة الدفع. هل أنت متأكد؟"}>{p.provider === MANUAL_PROVIDER ? "تسجيل الاسترداد" : "تنفيذ الاسترداد"}</SubmitButton>
              </ActionForm>
            </details>
          )}
        </section>
      ))}
      {rows.length === 0 && <div className="card muted">لا توجد عمليات.</div>}
    </>
  );
}
