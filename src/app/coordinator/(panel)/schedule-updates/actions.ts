"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { ensureWeeklyNotices } from "@/lib/schedule/notices";
import type { ActionResult } from "@/components/ActionForm";

export async function markNoticeReadAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("calendar.manage");
  await db.updateTable("schedule_notices").set({ read_at: new Date(), read_by: user.id }).where("id", "=", String(fd.get("id"))).execute();
  revalidatePath("/coordinator/schedule-updates");
  revalidatePath("/coordinator");
  return { ok: "تم." };
}

export async function refreshNoticesAction(_p?: ActionResult, _f?: FormData): Promise<ActionResult> {
  void _p; void _f;
  await requireUser("calendar.manage");
  const n = await ensureWeeklyNotices({ force: true });
  revalidatePath("/coordinator/schedule-updates");
  return { ok: n ? "حُدّث ملخص المواقيت." : "الملخص محدّث ولا تغيير جديد." };
}
