import { db } from "@/lib/db";
import { buildBookingMessage } from "@/lib/notifications/notify";

/** بعد «تم الدفع» أو «لم يدفع»: يوضح هل أُرسلت الرسالة آليًا، وإلا يعطي زر إرسالها يدويًا. */
export async function ManualResultNotice({ done, result, sent }: { done?: string; result?: string; sent?: string }) {
  if (!done || !/^[0-9a-f-]{36}$/i.test(done) || (result !== "paid" && result !== "unpaid")) return null;
  const b = await db.selectFrom("bookings").selectAll().where("id", "=", done).executeTakeFirst();
  if (!b) return null;
  const msg = await buildBookingMessage(b, result === "paid" ? "confirmation" : "cancellation");
  const auto = sent === "sent";
  return (
    <div className={`alert ${result === "paid" ? "alert-success" : "alert-warning"}`} role="status">
      <strong>{result === "paid" ? `تأكد الحجز ${b.reference} (${b.customer_name}).` : `أُلغي الحجز ${b.reference} لعدم السداد، وأصبح الموعد متاحًا لغيره.`}</strong>
      <div style={{ marginTop: 6 }}>
        {auto ? (result === "paid" ? "أُرسلت رسالة التأكيد للعميل آليًا عبر واتساب." : "أُرسلت رسالة الإلغاء للعميل آليًا عبر واتساب.")
          : "واتساب الآلي غير مفعّل — اضغط الزر لإرسال الرسالة الجاهزة للعميل:"}
      </div>
      {!auto && msg.waUrl && (
        <a className="btn btn-wa" style={{ marginTop: 8 }} href={msg.waUrl} target="_blank" rel="noopener noreferrer">
          {result === "paid" ? "إرسال رسالة تأكيد الحجز عبر واتساب" : "إرسال رسالة الإلغاء عبر واتساب"}
        </a>
      )}
    </div>
  );
}
