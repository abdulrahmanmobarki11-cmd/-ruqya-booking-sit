"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { ManualPaymentError, markBookingPaid, markBookingUnpaid, rejectReceipt } from "@/lib/booking/manual-payment";
import { db } from "@/lib/db";
import type { ActionResult } from "@/components/ActionForm";

async function ref(id: string) {
  return (await db.selectFrom("bookings").select("reference").where("id", "=", id).executeTakeFirst())?.reference ?? id;
}
const backPath = (fd: FormData, id: string) => (String(fd.get("back") ?? "pending") === "booking" ? `/coordinator/bookings/${id}` : "/coordinator/pending");
const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

export async function markPaidAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("payments.view");
  const id = String(fd.get("id") ?? "");
  if (!isId(id)) return { error: "بيانات غير صالحة" };
  const transferRef = String(fd.get("transferRef") ?? "").trim().slice(0, 100) || null;
  try {
    const r = await markBookingPaid(id, user, transferRef, {
      nameVisible: fd.get("nameVisible") === "1", dateVisible: fd.get("dateVisible") === "1",
      exceptionReason: String(fd.get("exceptionReason") ?? ""),
    });
    await audit(user, "booking.manual_paid", await ref(id), { transferRef: Boolean(transferRef) });
    revalidatePath("/coordinator/pending");
    redirect(`${backPath(fd, id)}?done=${id}&result=paid&sent=${r?.status ?? "none"}`);
  } catch (e) {
    if (e instanceof ManualPaymentError) return { error: e.message };
    throw e;
  }
}

export async function rejectReceiptAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("payments.view");
  const id = String(fd.get("id") ?? "");
  if (!isId(id)) return { error: "بيانات غير صالحة" };
  try {
    await rejectReceipt(id, user, String(fd.get("reason") ?? ""), String(fd.get("note") ?? ""));
    revalidatePath("/coordinator/pending");
    redirect(`${backPath(fd, id)}?rejected=${id}#b-${id}`);
  } catch (e) {
    if (e instanceof ManualPaymentError) return { error: e.message };
    throw e;
  }
}

export async function markUnpaidAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("payments.view");
  const id = String(fd.get("id") ?? "");
  if (!isId(id)) return { error: "بيانات غير صالحة" };
  try {
    const r = await markBookingUnpaid(id, user);
    await audit(user, "booking.manual_unpaid_cancel", await ref(id));
    revalidatePath("/coordinator/pending");
    redirect(`${backPath(fd, id)}?done=${id}&result=unpaid&sent=${r?.status ?? "none"}`);
  } catch (e) {
    if (e instanceof ManualPaymentError) return { error: e.message };
    throw e;
  }
}
