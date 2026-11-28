"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { setVisitStage, VisitError, type StageAction } from "@/lib/booking/visit";
import type { ActionResult } from "@/components/ActionForm";

const ACTIONS: StageAction[] = ["car", "hall", "sheikh", "done", "absent", "reset"];

export async function stageAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("bookings.manage");
  const action = String(fd.get("stage")) as StageAction;
  if (!ACTIONS.includes(action)) return { error: "إجراء غير صالح" };
  try {
    await setVisitStage(String(fd.get("id")), action, user);
  } catch (e) {
    if (e instanceof VisitError) return { error: e.message };
    throw e;
  }
  revalidatePath("/coordinator/today");
  return undefined;
}
