"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { SLOT_OCCUPYING } from "@/lib/booking/statuses";
import { isValidDay, riyadhToDate } from "@/lib/time";
import type { ActionResult } from "@/components/ActionForm";

export async function createVacationAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("vacations.manage");
  const start = String(fd.get("start") ?? ""); const end = String(fd.get("end") ?? "") || start;
  const title = String(fd.get("title") ?? "").trim().slice(0, 100) || "إجازة";
  if (!isValidDay(start) || !isValidDay(end) || end < start) return { error: "تواريخ غير صالحة" };
  const v = await db.insertInto("vacations").values({ start_date: start, end_date: end, title, created_by: user.id }).returning("id").executeTakeFirstOrThrow();
  const affected = await db.selectFrom("bookings").select((eb) => eb.fn.countAll<string>().as("n"))
    .where("day", ">=", start).where("day", "<=", end).where("status", "in", SLOT_OCCUPYING).executeTakeFirstOrThrow();
  if (fd.get("withAnnouncement") === "1") {
    await db.insertInto("announcements").values({
      title: String(fd.get("annTitle") ?? "").trim().slice(0, 120) || "إجازة",
      body: String(fd.get("annBody") ?? "").trim().slice(0, 1000) || "نعتذر عن استقبال الحجوزات خلال فترة الإجازة.",
      vacation_id: v.id, hide_mode: (["manual", "vacation_end", "return_day"].includes(String(fd.get("hideMode"))) ? String(fd.get("hideMode")) : "return_day") as "manual",
      created_by: user.id,
    }).execute();
  }
  await audit(user, "vacation.create", `${start}..${end}`, { title });
  revalidatePath("/coordinator/vacations");
  const n = Number(affected.n);
  return { ok: n ? `أُضيفت الإجازة. تنبيه: يوجد ${n} حجز قائم داخل الإجازة لم يُلغَ تلقائيًا — راجعها من صفحة الحجوزات.` : "أُضيفت الإجازة." };
}

export async function deleteVacationAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("vacations.manage");
  const id = String(fd.get("id"));
  const v = await db.deleteFrom("vacations").where("id", "=", id).returning(["start_date", "end_date"]).executeTakeFirst();
  if (v) await audit(user, "vacation.delete", `${v.start_date}..${v.end_date}`);
  revalidatePath("/coordinator/vacations");
  return { ok: "حُذفت الإجازة." };
}

function parseLocal(v: FormDataEntryValue | null): Date | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(String(v ?? ""));
  return m ? riyadhToDate(m[1], Number(m[2]) * 60 + Number(m[3])) : null;
}

export async function saveAnnouncementAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("vacations.manage");
  const id = String(fd.get("id") ?? "");
  const values = {
    title: String(fd.get("title") ?? "").trim().slice(0, 120),
    body: String(fd.get("body") ?? "").trim().slice(0, 1000),
    title_en: String(fd.get("titleEn") ?? "").trim().slice(0, 120) || null,
    body_en: String(fd.get("bodyEn") ?? "").trim().slice(0, 1000) || null,
    vacation_id: String(fd.get("vacationId") ?? "") || null,
    is_visible: fd.get("isVisible") === "1",
    show_from: parseLocal(fd.get("showFrom")),
    show_until: parseLocal(fd.get("showUntil")),
    hide_mode: (["manual", "vacation_end", "return_day"].includes(String(fd.get("hideMode"))) ? String(fd.get("hideMode")) : "manual") as "manual" | "vacation_end" | "return_day",
    updated_at: new Date(),
  };
  if (!values.title || !values.body) return { error: "العنوان والنص مطلوبان" };
  if (id) await db.updateTable("announcements").set(values).where("id", "=", id).execute();
  else await db.insertInto("announcements").values({ ...values, created_by: user.id }).execute();
  await audit(user, id ? "announcement.update" : "announcement.create", values.title, { visible: values.is_visible });
  revalidatePath("/coordinator/vacations");
  revalidatePath("/");
  return { ok: "حُفظ الإعلان." };
}

export async function deleteAnnouncementAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("vacations.manage");
  await db.deleteFrom("announcements").where("id", "=", String(fd.get("id"))).execute();
  await audit(user, "announcement.delete", String(fd.get("id")));
  revalidatePath("/coordinator/vacations");
  return { ok: "حُذف الإعلان." };
}
