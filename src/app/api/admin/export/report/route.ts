import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth/api";
import { rangeStats } from "@/lib/coordinator/stats";
import { csvCell } from "@/lib/validation";
import { isValidDay } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = await apiUser("reports.view");
  if (u instanceof NextResponse) return u;
  const sp = new URL(req.url).searchParams;
  const from = sp.get("from") ?? "", to = sp.get("to") ?? "";
  if (!isValidDay(from) || !isValidDay(to) || from > to) return NextResponse.json({ error: "invalid range" }, { status: 400 });
  const s = await rangeStats(from, to);
  const rows: [string, string | number][] = [
    ["من", from], ["إلى", to], ["الأيام المفتوحة", s.openDays], ["السعة", s.capacity], ["الحجوزات", s.bookings],
    ["نسبة الإشغال", s.occupancy === null ? "غير متاح" : (s.occupancy * 100).toFixed(1) + "%"], ["مكتملة", s.completed], ["عدم حضور", s.noShows],
    ["إلغاءات", s.cancelled], ["طلبات تأجيل", s.rescheduleRequests], ["طلبات استرداد", s.refundRequests], ["محاولات غير مكتملة", s.abandoned],
    ["المدفوع (ريال)", s.paidTotalHalalas / 100], ["المسترد (ريال)", s.refundedTotalHalalas / 100],
    ...Object.entries(s.byPeriod).map(([k, v]) => [`حجوزات فترة ${k}`, v] as [string, number]),
    ...Object.entries(s.byDay).sort().map(([k, v]) => [`حجوزات ${k}`, v] as [string, number]),
  ];
  if (s.sampleNote) rows.push(["ملاحظة", s.sampleNote]);
  return new NextResponse("﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="report-${from}-${to}.csv"`, "Cache-Control": "no-store" },
  });
}
