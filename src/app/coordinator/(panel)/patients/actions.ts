"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { getSetting } from "@/lib/settings";
import type { ActionResult } from "@/components/ActionForm";

/** تحديث ملف المريض: تفضيل الشيخ، الخصم، استثناء الفاصل، السماح بحجز مرة، والملاحظات. */
export async function savePatientAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("bookings.manage");
  const id = String(fd.get("id") ?? "");
  const p = await db.selectFrom("patients").select(["id"]).where("id", "=", id).executeTakeFirst();
  if (!p) return { error: "الملف غير موجود" };

  const schedule = await getSetting("schedule");
  const pref = String(fd.get("preferredPeriod") ?? "");
  if (pref && !schedule.periods.some((x) => x.key === pref)) return { error: "فترة غير صالحة" };

  const discountSar = Number(String(fd.get("discount") ?? "0"));
  if (!Number.isFinite(discountSar) || (discountSar !== 0 && (discountSar < 30 || discountSar > 50))) return { error: "الخصم يكون من 30 إلى 50 ريالًا، أو بدون خصم" };

  const gapMode = String(fd.get("gapMode") ?? "default");
  let gap: number | null = null;
  if (gapMode === "weekly") gap = 7;
  else if (gapMode === "consecutive") gap = 1;
  else if (gapMode === "custom") {
    gap = Number(fd.get("gapDays"));
    if (!Number.isInteger(gap) || gap < 1 || gap > 365) return { error: "عدد الأيام بين الزيارات غير صالح" };
  }

  const values = {
    preferred_period: pref || null,
    discount_halalas: Math.round(discountSar * 100),
    min_gap_days: gap,
    allow_once: fd.get("allowOnce") === "1",
    notes: String(fd.get("notes") ?? "").trim().slice(0, 500) || null,
    updated_at: new Date(), updated_by: user.id,
  };
  await db.updateTable("patients").set(values).where("id", "=", id).execute();
  await audit(user, "patient.update", id, { preferred: values.preferred_period, discount: values.discount_halalas, gap, allowOnce: values.allow_once });
  revalidatePath(`/coordinator/patients/${id}`);
  return { ok: "حُفظ ملف المريض. يطبَّق على الحجوزات الجديدة فقط." };
}
