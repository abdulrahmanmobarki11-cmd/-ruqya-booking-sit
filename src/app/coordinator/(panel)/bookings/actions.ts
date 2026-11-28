"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { logBookingEvent } from "@/lib/booking/events";
import { MANUAL_TRANSITIONS, BOOKING_STATUS_AR } from "@/lib/booking/statuses";
import type { BookingStatus } from "@/lib/db/schema";
import { notifyBooking } from "@/lib/notifications/notify";
import { setCaseNote } from "@/lib/booking/case-note";
import type { ActionResult } from "@/components/ActionForm";

const statusSchema = z.object({
  id: z.string().uuid(),
  to: z.enum(["pending_payment", "confirmed", "reschedule_requested", "refund_requested", "cancelled", "no_show", "completed"]),
  note: z.string().trim().max(500),
});

export async function changeStatusAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("bookings.manage");
  const p = statusSchema.safeParse({ id: fd.get("id"), to: fd.get("to"), note: fd.get("note") ?? "" });
  if (!p.success) return { error: "بيانات غير صالحة" };
  const b = await db.selectFrom("bookings").select(["id", "status", "reference", "day", "slot_start"]).where("id", "=", p.data.id).executeTakeFirst();
  if (!b) return { error: "الحجز غير موجود" };
  if (!MANUAL_TRANSITIONS[b.status].includes(p.data.to)) return { error: `لا يمكن الانتقال من «${BOOKING_STATUS_AR[b.status]}» إلى «${BOOKING_STATUS_AR[p.data.to]}»` };
  if (p.data.to === "cancelled" && !p.data.note) return { error: "يجب كتابة سبب الإلغاء" };
  try {
    await db.updateTable("bookings").set({
      status: p.data.to as BookingStatus, updated_at: new Date(),
      ...(p.data.to === "cancelled" ? { cancel_reason: "admin", hold_expires_at: null, cancelled_at: new Date() } : {}),
    }).where("id", "=", b.id).where("status", "=", b.status).execute();
  } catch (e) {
    if ((e as { code?: string }).code === "23P01") return { error: "لا يمكن إعادة تفعيل الحجز: الموعد محجوز الآن لعميل آخر." };
    throw e;
  }
  await logBookingEvent(db, { bookingId: b.id, type: "status_changed", from: b.status, to: p.data.to, actor: { type: "user", id: user.id, name: user.name }, note: p.data.note || null });
  // عند الإلغاء: يُفتح الموعد للعملاء مباشرة، إلا إن اختار المنسق إبقاءه مغلقًا ليفتحه لاحقًا بزر.
  let keptClosed = false;
  if (p.data.to === "cancelled" && fd.get("reopenSlot") !== "1") {
    await db.insertInto("closures").values({ kind: "slot", day: b.day, slot_start: b.slot_start, reason: `موعد حجز ملغى (${b.reference}) — بانتظار فتحه`, created_by: user.id }).execute();
    keptClosed = true;
  }
  await audit(user, "booking.status", b.reference, { from: b.status, to: p.data.to });
  revalidatePath(`/coordinator/bookings/${b.id}`);
  if (p.data.to === "cancelled") redirect(`/coordinator/bookings/${b.id}?notice=${keptClosed ? "cancelled_closed" : "cancelled_open"}`);
  return { ok: `تم تغيير الحالة إلى «${BOOKING_STATUS_AR[p.data.to]}».` };
}

export async function resolveReviewAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("bookings.manage");
  const id = String(fd.get("id")); const note = String(fd.get("note") ?? "").trim().slice(0, 500);
  if (!note) return { error: "اكتب ملاحظة بما تم" };
  await db.updateTable("bookings").set({ needs_review: false, review_note: null }).where("id", "=", id).execute();
  await logBookingEvent(db, { bookingId: id, type: "review_resolved", actor: { type: "user", id: user.id, name: user.name }, note });
  revalidatePath(`/coordinator/bookings/${id}`);
  return { ok: "تم إغلاق التنبيه" };
}

export async function resendConfirmationAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("messages.manage");
  const id = String(fd.get("id"));
  const b = await db.selectFrom("bookings").select(["status", "reference"]).where("id", "=", id).executeTakeFirst();
  if (!b || b.status !== "confirmed") return { error: "يمكن إرسال التأكيد للحجوزات المؤكدة فقط" };
  await db.deleteFrom("notifications").where("booking_id", "=", id).where("kind", "=", "confirmation").where("status", "!=", "sent").execute();
  const r = await notifyBooking(id, "confirmation");
  await audit(user, "notification.resend", b.reference);
  revalidatePath(`/coordinator/bookings/${id}`);
  if (!r) return { ok: "رسالة التأكيد أُرسلت سابقًا بنجاح." };
  return r.status === "sent" ? { ok: "أُرسلت رسالة التأكيد." } : r.status === "pending_setup"
    ? { ok: "خدمة واتساب غير مفعّلة: استخدم زر «إرسال يدوي عبر واتساب»." } : { error: `فشل الإرسال: ${r.error}` };
}

export async function anonymizeAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("privacy.manage");
  const id = String(fd.get("id"));
  if (fd.get("confirm") !== "حذف") return { error: "اكتب كلمة «حذف» للتأكيد" };
  const b = await db.selectFrom("bookings").select(["reference", "status", "slot_end"]).where("id", "=", id).executeTakeFirst();
  if (!b) return { error: "غير موجود" };
  if (["pending_payment", "confirmed", "reschedule_requested", "refund_requested"].includes(b.status) && b.slot_end > new Date()) {
    return { error: "لا يمكن حذف بيانات حجز نشط قادم. ألغِه أولًا." };
  }
  await db.updateTable("bookings").set({ customer_name: "—", customer_phone: "—", patient_age: null, national_id_enc: null, national_id_hash: null, case_note_enc: null, anonymized_at: new Date() }).where("id", "=", id).execute();
  await db.updateTable("notifications").set({ body: "[محذوف]" }).where("booking_id", "=", id).execute();
  // ملف المريض يُحذف إن لم يبق له حجز غير محذوف البيانات
  const pid = (await db.selectFrom("bookings").select("patient_id").where("id", "=", id).executeTakeFirst())?.patient_id;
  await db.updateTable("bookings").set({ patient_id: null }).where("id", "=", id).execute();
  if (pid) {
    const left = await db.selectFrom("bookings").select("id").where("patient_id", "=", pid).where("anonymized_at", "is", null).executeTakeFirst();
    if (!left) await db.deleteFrom("patients").where("id", "=", pid).execute();
  }
  await logBookingEvent(db, { bookingId: id, type: "anonymized", actor: { type: "user", id: user.id, name: user.name }, note: "حُذفت بيانات العميل الشخصية، وبقيت السجلات المالية" });
  await audit(user, "privacy.anonymize", b.reference);
  revalidatePath(`/coordinator/bookings/${id}`);
  return { ok: "تم حذف البيانات الشخصية لهذا الحجز." };
}

/** ملاحظة الحالة لزيارة (مشفّرة). لا يُسجَّل نصها في سجل التدقيق. */
export async function saveCaseNoteAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("bookings.manage");
  const id = String(fd.get("id") ?? "");
  if (!z.string().uuid().safeParse(id).success) return { error: "بيانات غير صالحة" };
  const note = String(fd.get("note") ?? "");
  await setCaseNote(id, note, user.id);
  await audit(user, "booking.case_note", id, { cleared: !note.trim() });
  revalidatePath(`/coordinator/bookings/${id}`);
  revalidatePath("/coordinator/today");
  return { ok: "حُفظت الملاحظة." };
}
