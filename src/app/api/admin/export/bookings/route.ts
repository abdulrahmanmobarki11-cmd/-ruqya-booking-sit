import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth/api";
import { audit } from "@/lib/audit";
import { queryBookings } from "@/lib/coordinator/bookings-query";
import { BOOKING_STATUS_AR, PAYMENT_STATUS_AR } from "@/lib/booking/statuses";
import { csvCell, maskNationalId, maskPhone } from "@/lib/validation";
import { decrypt } from "@/lib/crypto";
import { formatTimeAr } from "@/lib/time";

export const dynamic = "force-dynamic";

/** تصدير الحقول اللازمة فقط. الجوال مُقنّع افتراضيًا، والتصدير الكامل يُسجَّل في سجل التدقيق. */
export async function GET(req: Request) {
  const u = await apiUser("bookings.export");
  if (u instanceof NextResponse) return u;
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const full = sp.fullPhone === "1";
  const { rows } = await queryBookings(sp, 10000);
  const header = ["رقم الحجز", "التاريخ", "الوقت", "الفترة", "اسم المريض", "العمر", "الهوية/الإقامة", "الجوال", "حالة الحجز", "حالة الدفع", "المبلغ (ريال)"];
  const lines = [header.map(csvCell).join(",")];
  for (const b of rows) {
    let nid = "";
    if (b.national_id_enc) { try { const v = decrypt(b.national_id_enc); nid = full ? v : maskNationalId(v); } catch { nid = "—"; } }
    lines.push([b.reference, b.day, formatTimeAr(b.slot_start), b.period_key, b.customer_name, b.patient_age ?? "", nid, full ? b.customer_phone : maskPhone(b.customer_phone),
      BOOKING_STATUS_AR[b.status], PAYMENT_STATUS_AR[b.payment_status], b.price_halalas / 100].map(csvCell).join(","));
  }
  await audit(u, "export.bookings", null, { rows: rows.length, fullPhone: full });
  return new NextResponse("﻿" + lines.join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="bookings-${Date.now()}.csv"`, "Cache-Control": "no-store" },
  });
}
