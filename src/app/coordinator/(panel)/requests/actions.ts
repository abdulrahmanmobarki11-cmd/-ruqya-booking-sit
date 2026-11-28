"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { getDaySlots, isDayBookable } from "@/lib/booking/availability";
import { logBookingEvent } from "@/lib/booking/events";
import { getSetting } from "@/lib/settings";
import { riyadhToDate } from "@/lib/time";
import { saveImageUpload } from "@/lib/uploads";
import type { ActionResult } from "@/components/ActionForm";

/** يحوّل قيمة datetime-local (بتوقيت الرياض) إلى Date. */
function parseLocal(v: string): Date | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(v);
  return m ? riyadhToDate(m[1], Number(m[2]) * 60 + Number(m[3])) : null;
}

export async function createRequestAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("requests.manage");
  const bookingId = String(fd.get("bookingId") ?? "");
  const type = fd.get("type") === "refund" ? "refund" : "reschedule";
  const received = parseLocal(String(fd.get("receivedAt") ?? ""));
  if (!received || received > new Date(Date.now() + 5 * 60000)) return { error: "وقت الاستلام غير صالح" };
  const b = await db.selectFrom("bookings").select(["id", "day", "slot_start", "status", "reference"]).where("id", "=", bookingId).executeTakeFirst();
  if (!b) return { error: "الحجز غير موجود" };
  if (!["confirmed", "no_show", "reschedule_requested", "refund_requested"].includes(b.status)) return { error: "لا يمكن تسجيل طلب على حجز بهذه الحالة" };

  // «قبل الموعد بـ 24 ساعة على الأقل» (سياسة الاسترداد والتأجيل).
  const timing = received >= b.slot_start ? "after_appointment" : received.getTime() <= b.slot_start.getTime() - 24 * 3600_000 ? "on_time" : "late";

  let attachment: { path: string; mime: string } | null = null;
  const file = fd.get("attachment");
  const privacy = await getSetting("privacy");
  if (file instanceof File && file.size > 0) {
    if (!privacy.storeRequestAttachments) return { error: "حفظ المرفقات معطّل من إعدادات الخصوصية" };
    try { attachment = await saveImageUpload(file); } catch (e) { return { error: (e as Error).message }; }
  }

  await db.insertInto("customer_requests").values({
    booking_id: b.id, type, received_at: received, timing, confirmation_seen: fd.get("confirmationSeen") === "1",
    customer_note: String(fd.get("customerNote") ?? "").trim().slice(0, 300) || null, created_by: user.id,
    attachment_path: attachment?.path ?? null, attachment_mime: attachment?.mime ?? null,
    attachment_expires_at: attachment ? new Date(Date.now() + privacy.attachmentRetentionDays * 86400_000) : null,
  }).execute();
  const newStatus = type === "refund" ? "refund_requested" : "reschedule_requested";
  if (b.status === "confirmed" || b.status === "no_show") {
    await db.updateTable("bookings").set({ status: newStatus, updated_at: new Date() }).where("id", "=", b.id).execute();
  }
  await logBookingEvent(db, { bookingId: b.id, type: `request_${type}`, from: b.status, to: newStatus, actor: { type: "user", id: user.id, name: user.name },
    note: `طلب ${type === "refund" ? "استرداد" : "تأجيل"} (${timing === "on_time" ? "في الموعد المحدد" : timing === "late" ? "قبل الموعد بأقل من 24 ساعة" : "بعد الموعد"})` });
  await audit(user, "request.create", b.reference, { type, timing });
  revalidatePath("/coordinator/requests");
  revalidatePath(`/coordinator/bookings/${b.id}`);
  return { ok: timing === "on_time" ? "تم تسجيل الطلب." : "تم تسجيل الطلب. وصل قبل الموعد بأقل من 24 ساعة: حسب السياسة لا يحق للعميل المطالبة بالمبلغ، والقرار للشيخ أو المنسق." };
}

export async function decideRequestAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("requests.manage");
  const id = String(fd.get("id") ?? "");
  const decision = fd.get("decision") === "approve" ? "approved" : "rejected";
  const note = String(fd.get("note") ?? "").trim().slice(0, 500);
  if (!note) return { error: "اكتب ملاحظة القرار" };
  const r = await db.selectFrom("customer_requests").innerJoin("bookings", "bookings.id", "customer_requests.booking_id")
    .select(["customer_requests.id", "customer_requests.type", "customer_requests.timing", "customer_requests.status as rstatus",
      "bookings.id as bid", "bookings.status as bstatus", "bookings.slot_start", "bookings.reference", "bookings.day"])
    .where("customer_requests.id", "=", id).executeTakeFirst();
  if (!r || r.rstatus !== "pending") return { error: "الطلب غير موجود أو سبق البت فيه" };
  const exception = r.timing !== "on_time" && decision === "approved";
  const actor = { type: "user" as const, id: user.id, name: user.name };

  if (decision === "approved" && r.type === "reschedule") {
    const newDay = String(fd.get("newDay") ?? "");
    const newSlot = String(fd.get("newSlot") ?? "");
    if (!newDay || !newSlot) return { error: "اختر اليوم والموعد الجديد لإعادة الجدولة" };
    if (!(await isDayBookable(newDay))) return { error: "اليوم الجديد غير مفتوح للحجز" };
    const { slots } = await getDaySlots(newDay);
    const s = slots.find((x) => x.start === new Date(newSlot).toISOString());
    if (!s || s.state !== "available") return { error: "الموعد الجديد غير متاح" };
    try {
      await db.updateTable("bookings").set({
        day: newDay, slot_start: s.start, slot_end: s.end, period_key: s.periodKey, status: "confirmed", reminder_sent_at: null, updated_at: new Date(),
      }).where("id", "=", r.bid).execute();
    } catch (e) {
      if ((e as { code?: string }).code === "23P01") return { error: "الموعد الجديد حُجز للتو. اختر موعدًا آخر." };
      throw e;
    }
    if (fd.get("reopenOldSlot") !== "1") {
      await db.insertInto("closures").values({ kind: "slot", day: r.day, slot_start: r.slot_start, reason: `موعد سابق لحجز مؤجَّل (${r.reference}) — بانتظار فتحه`, created_by: user.id }).execute();
    }
    await logBookingEvent(db, { bookingId: r.bid, type: "rescheduled", from: r.bstatus, to: "confirmed", actor,
      note: `أُعيدت الجدولة من ${r.slot_start.toISOString()} إلى ${s.start}${exception ? " (استثناء لعذر)" : ""}`, data: { from: r.slot_start.toISOString(), to: s.start } });
  } else if (decision === "approved" && r.type === "refund") {
    await logBookingEvent(db, { bookingId: r.bid, type: "refund_approved", actor, note: "اعتُمد طلب الاسترداد — يُنفذ من صفحة المدفوعات بواسطة مستخدم مخوّل" });
  } else {
    const back = r.slot_start < new Date() ? "no_show" : "confirmed";
    if (r.bstatus === "reschedule_requested" || r.bstatus === "refund_requested") {
      await db.updateTable("bookings").set({ status: back, updated_at: new Date() }).where("id", "=", r.bid).execute();
    }
    await logBookingEvent(db, { bookingId: r.bid, type: "request_rejected", from: r.bstatus, to: back, actor, note });
  }

  await db.updateTable("customer_requests").set({
    status: decision, decision_note: note, decided_by: user.id, decided_by_name: user.name, decided_at: new Date(), exception_granted: exception,
  }).where("id", "=", id).execute();
  await audit(user, "request.decide", r.reference, { decision, type: r.type, exception });
  revalidatePath("/coordinator/requests");
  redirect(`/coordinator/requests?notice=${decision === "approved" ? `request_approved_${r.type}` : "request_rejected"}`);
}
