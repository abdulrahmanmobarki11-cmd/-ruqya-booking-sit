import { NextResponse } from "next/server";
import { bookingOpen } from "@/lib/readiness";
import { BookingError, bookingErrorText, createBookingGroup } from "@/lib/booking/service";
import { db } from "@/lib/db";
import { notifyBooking } from "@/lib/notifications/notify";
import { langFromRequest } from "@/lib/i18n/locale";
import { PaymentConfigError } from "@/lib/payments/types";
import { rateLimit } from "@/lib/ratelimit";
import { clientIpFrom } from "@/lib/request";
import { createGroupSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const lang = langFromRequest(req);
  const L = (ar: string, en: string) => (lang === "en" ? en : ar);
  if (!(await bookingOpen())) {
    return NextResponse.json({ error: lang === "en" ? "Online booking is not available yet" : "الحجز عبر الموقع غير متاح حاليًا" }, { status: 503 });
  }
  const ip = clientIpFrom(req.headers);
  if (!(await rateLimit(`book:${ip}`, 8, 600))) {
    return NextResponse.json({ error: L("محاولات كثيرة. يرجى الانتظار عشر دقائق ثم المحاولة مجددًا.", "Too many attempts. Please wait ten minutes and try again.") }, { status: 429 });
  }
  let json: unknown;
  try { json = await req.json(); } catch { return NextResponse.json({ error: L("طلب غير صالح", "Invalid request") }, { status: 400 }); }
  const parsed = createGroupSchema.safeParse(json);
  if (!parsed.success) {
    // مفاتيح الحقول: phone، أو p0.name / p1.nationalId … لكل مريض
    const fields: Record<string, string> = {};
    for (const i of parsed.error.issues) {
      const key = i.path[0] === "patients" && typeof i.path[1] === "number" ? `p${i.path[1]}.${String(i.path[2] ?? "")}` : String(i.path[0] ?? "form");
      fields[key] ??= i.message;
    }
    return NextResponse.json({ error: L("يرجى تصحيح البيانات المدخلة", "Please correct the highlighted details"), fields }, { status: 422 });
  }
  // حد إضافي لكل رقم جوال لمنع حجز عدد كبير من المواعيد المؤقتة.
  if (!(await rateLimit(`book-phone:${parsed.data.phone}`, 4, 3600))) {
    return NextResponse.json({ error: L("تجاوزت عدد محاولات الحجز المسموح بها لهذا الرقم. حاول لاحقًا أو تواصل معنا.", "Too many booking attempts for this number. Please try later or contact us.") }, { status: 429 });
  }
  try {
    const r = await createBookingGroup({ ...parsed.data, lang });
    // رسالة الدفع الموحدة: تُرسل آليًا إن كان واتساب مربوطًا، وإلا تُسجَّل ويرسلها المنسق يدويًا.
    // (وتظهر للعميل فورًا في صفحة طلبه مع باركود الحساب ورفع الإيصال.)
    if (!r.checkoutUrl) {
      const lead = await db.selectFrom("bookings").select("id").where("reference", "=", r.reference).executeTakeFirst();
      if (lead) await notifyBooking(lead.id, "payment_request").catch((e) => console.error("payment_request notify:", (e as Error).message));
    }
    // في وضع التحويل البنكي لا توجد صفحة دفع: يُحوَّل العميل لصفحة حالة طلبه.
    return NextResponse.json({ reference: r.reference, redirectUrl: r.checkoutUrl ?? r.statusUrl });
  } catch (e) {
    if (e instanceof BookingError) {
      const status = e.code === "payment_unavailable" ? 503 : 409;
      const code = e.code === "taken" ? "slot_unavailable" : e.code === "policy_changed" ? "invalid" : e.code;
      return NextResponse.json({ error: bookingErrorText(e, lang), code, patientIndex: e.data.patientIndex ?? null }, { status });
    }
    if (e instanceof PaymentConfigError) {
      console.error("payment config:", e.message);
      return NextResponse.json({ error: L("الدفع الإلكتروني غير مهيأ حاليًا. لم يُحجز الموعد.", "Online payment is not set up. The appointment was not booked.") }, { status: 503 });
    }
    console.error("booking error:", (e as Error).message);
    return NextResponse.json({ error: L("حدث خطأ غير متوقع. لم يُحجز الموعد.", "Something went wrong. The appointment was not booked.") }, { status: 500 });
  }
}
