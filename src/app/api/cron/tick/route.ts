import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { runTick } from "@/lib/jobs";

export const dynamic = "force-dynamic";

async function handle(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json({ ok: true, ...(await runTick()) });
}
export const GET = handle;
export const POST = handle;
