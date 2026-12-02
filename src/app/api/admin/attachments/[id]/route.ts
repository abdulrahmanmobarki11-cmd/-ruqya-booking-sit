import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiUser } from "@/lib/auth/api";
import { audit } from "@/lib/audit";
import { uploadsDir } from "@/lib/uploads";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const u = await apiUser("requests.manage");
  if (u instanceof NextResponse) return u;
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const r = await db.selectFrom("customer_requests").select(["attachment_path", "attachment_mime"]).where("id", "=", id).executeTakeFirst();
  if (!r?.attachment_path || !r.attachment_mime) return NextResponse.json({ error: "not found" }, { status: 404 });
  const resolved = path.resolve(r.attachment_path);
  if (!resolved.startsWith(uploadsDir() + path.sep)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const data = await fs.readFile(resolved).catch(() => null);
  if (!data) return NextResponse.json({ error: "not found" }, { status: 404 });
  await audit(u, "attachment.view", id);
  return new NextResponse(new Uint8Array(data), { headers: { "Content-Type": r.attachment_mime, "Cache-Control": "private, no-store", "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff" } });
}
