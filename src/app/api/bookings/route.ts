import { NextResponse } from "next/server";
import { BookingError, createBooking } from "@/lib/booking/service";
import { PaymentConfigError } from "@/lib/payments/types";
import { rateLimit } from "@/lib/ratelimit";
import { clientIpFrom } from "@/lib/request";
import { createBookingSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const ip = clientIpFrom(req.headers);
  if (!(await rateLimit(`book:${ip}`, 8, 600))) {
    return NextResponse.json({ error: "محاولات كثيرة. يرجى الانتظار عشر دقائق ثم المحاولة مجددًا." }, { status: 429 });
  }
  let json: unknown;
  try { json = await req.json(); } catch { return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 }); }
  const parsed = createBookingSchema.safeParse(json);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const i of parsed.error.issues) fields[String(i.path[0] ?? "form")] ??= i.message;
    return NextResponse.json({ error: "يرجى تصحيح البيانات المدخلة", fields }, { status: 422 });
  }
  // حد إضافي لكل رقم جوال لمنع حجز عدد كبير من المواعيد المؤقتة.
  if (!(await rateLimit(`book-phone:${parsed.data.phone}`, 4, 3600))) {
    return NextResponse.json({ error: "تجاوزت عدد محاولات الحجز المسموح بها لهذا الرقم. حاول لاحقًا أو تواصل معنا." }, { status: 429 });
  }
  try {
    const r = await createBooking(parsed.data);
    // في وضع التحويل البنكي لا توجد صفحة دفع: يُحوَّل العميل لصفحة حالة طلبه.
    return NextResponse.json({ reference: r.reference, redirectUrl: r.checkoutUrl ?? r.statusUrl });
  } catch (e) {
    if (e instanceof BookingError) {
      const status = e.code === "payment_unavailable" ? 503 : 409;
      return NextResponse.json({ error: e.message, code: e.code }, { status });
    }
    if (e instanceof PaymentConfigError) {
      console.error("payment config:", e.message);
      return NextResponse.json({ error: "الدفع الإلكتروني غير مهيأ حاليًا. لم يُحجز الموعد." }, { status: 503 });
    }
    console.error("booking error:", (e as Error).message);
    return NextResponse.json({ error: "حدث خطأ غير متوقع. لم يُحجز الموعد." }, { status: 500 });
  }
}
