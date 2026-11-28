"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { SLOT_OCCUPYING } from "@/lib/booking/statuses";
import { isValidDay, riyadhDay } from "@/lib/time";
import { isNonBookingDay } from "@/lib/support-hours";
import type { ActionResult } from "@/components/ActionForm";

export async function setDaysOpenAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("calendar.manage");
  const days = fd.getAll("day").map(String).filter(isValidDay);
  const mode = fd.get("mode") === "close" ? "close" : "open";
  if (!days.length) return { error: "اختر يومًا واحدًا على الأقل" };
  const today = riyadhDay();
  if (days.some((d) => d < today)) return { error: "لا يمكن تعديل أيام ماضية" };
  if (mode === "open") {
    // السبت مخصص لاستفسارات واتساب فقط، ولا يُفتح لحجوزات الرقية.
    const saturdays = days.filter(isNonBookingDay);
    const toOpen = days.filter((d) => !isNonBookingDay(d));
    if (!toOpen.length) return { error: "يوم السبت مخصص لاستفسارات واتساب فقط، ولا يُفتح لحجوزات الرقية." };
    await db.insertInto("open_days").values(toOpen.map((d) => ({ day: d, opened_by: user.id }))).onConflict((oc) => oc.column("day").doNothing()).execute();
    await audit(user, "calendar.open_days", toOpen.join(","));
    revalidatePath("/coordinator/calendar");
    return { ok: `فُتح ${toOpen.length} يوم للحجز.${saturdays.length ? ` لم يُفتح ${saturdays.length} يوم سبت لأنه مخصص لاستفسارات واتساب فقط.` : ""}` };
  }
  const active = await db.selectFrom("bookings").select(["day", (eb) => eb.fn.countAll<string>().as("n")])
    .where("day", "in", days).where("status", "in", SLOT_OCCUPYING).groupBy("day").execute();
  await db.deleteFrom("open_days").where("day", "in", days).execute();
  await audit(user, "calendar.close_days", days.join(","), { withBookings: active.map((a) => a.day) });
  revalidatePath("/coordinator/calendar");
  return active.length
    ? { ok: `أُغلقت الأيام للحجز الجديد. تنبيه: توجد حجوزات قائمة في ${active.map((a) => `${a.day} (${a.n})`).join("، ")} ولم تُلغَ تلقائيًا — راجعها وتواصل مع العملاء.` }
    : { ok: `أُغلق ${days.length} يوم للحجز.` };
}

export async function closePeriodAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("calendar.manage");
  const day = String(fd.get("day")); const periodKey = String(fd.get("periodKey")); const reason = String(fd.get("reason") ?? "").trim().slice(0, 200);
  if (!isValidDay(day) || !periodKey) return { error: "بيانات غير صالحة" };
  if (!reason) return { error: "اكتب سبب الإغلاق" };
  await db.insertInto("closures").values({ kind: "period", day, period_key: periodKey, reason, created_by: user.id }).execute();
  await audit(user, "calendar.close_period", `${day}:${periodKey}`, { reason });
  revalidatePath("/coordinator/calendar");
  return { ok: "أُغلقت الفترة. الحجوزات القائمة فيها لم تتغير." };
}

export async function closeSlotAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("calendar.manage");
  const day = String(fd.get("day")); const slot = String(fd.get("slot")); const reason = String(fd.get("reason") ?? "").trim().slice(0, 200) || "إغلاق إداري";
  const at = new Date(slot);
  if (!isValidDay(day) || isNaN(at.getTime())) return { error: "بيانات غير صالحة" };
  await db.insertInto("closures").values({ kind: "slot", day, slot_start: at, reason, created_by: user.id }).execute();
  await audit(user, "calendar.close_slot", `${day}:${slot}`, { reason });
  revalidatePath("/coordinator/calendar");
  return { ok: "أُغلق الموعد." };
}

export async function reopenClosureAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("calendar.manage");
  const id = String(fd.get("id"));
  const c = await db.deleteFrom("closures").where("id", "=", id).returning(["day", "kind"]).executeTakeFirst();
  if (!c) return { error: "غير موجود" };
  await audit(user, "calendar.reopen", `${c.day}:${c.kind}`);
  revalidatePath("/coordinator/calendar");
  const back = String(fd.get("back") ?? "");
  if (/^\/coordinator\/bookings\/[0-9a-f-]{36}$/.test(back)) redirect(`${back}?notice=slot_reopened`);
  return { ok: "أُعيد الفتح." };
}
