import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiUser } from "@/lib/auth/api";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/** تصدير بيانات عميل (حق الاطلاع) — كل حجوزات نفس رقم الجوال، دون بيانات داخلية. */
export async function GET(req: Request) {
  const u = await apiUser("privacy.manage");
  if (u instanceof NextResponse) return u;
  const id = new URL(req.url).searchParams.get("booking") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const b = await db.selectFrom("bookings").select(["customer_phone"]).where("id", "=", id).executeTakeFirst();
  if (!b || b.customer_phone === "—") return NextResponse.json({ error: "not found" }, { status: 404 });
  const rows = await db.selectFrom("bookings").select(["reference", "customer_name", "customer_phone", "day", "slot_start", "status", "payment_status", "price_halalas", "created_at", "terms_version", "consent_at"])
    .where("customer_phone", "=", b.customer_phone).orderBy("created_at").execute();
  await audit(u, "privacy.export", null, { bookings: rows.length });
  return new NextResponse(JSON.stringify({ exportedAt: new Date().toISOString(), bookings: rows }, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="customer-data-${Date.now()}.json"`, "Cache-Control": "no-store" },
  });
}
