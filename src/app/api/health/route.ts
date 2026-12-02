import { NextResponse } from "next/server";
import { sql } from "kysely";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** فحص صحة الخادم وقاعدة البيانات (للاستضافة ومراقبة التشغيل). لا يكشف أي بيانات. */
export async function GET() {
  try {
    await sql`select 1`.execute(db);
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
