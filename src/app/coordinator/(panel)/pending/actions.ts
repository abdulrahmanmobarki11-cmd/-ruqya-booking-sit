"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { ManualPaymentError, markBookingPaid, markBookingUnpaid } from "@/lib/booking/manual-payment";
import { db } from "@/lib/db";
import type { ActionResult } from "@/components/ActionForm";

async function ref(id: string) {
  return (await db.selectFrom("bookings").select("reference").where("id", "=", id).executeTakeFirst())?.reference ?? id;
}

export async function markPaidAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("payments.view");
  const id = String(fd.get("id") ?? "");
  const transferRef = String(fd.get("transferRef") ?? "").trim().slice(0, 100) || null;
  const back = String(fd.get("back") ?? "pending") === "booking" ? `/coordinator/bookings/${id}` : "/coordinator/pending";
  try {
    const r = await markBookingPaid(id, user, transferRef);
    await audit(user, "booking.manual_paid", await ref(id), { transferRef: Boolean(transferRef) });
    revalidatePath("/coordinator/pending");
    redirect(`${back}?done=${id}&result=paid&sent=${r?.status ?? "none"}`);
  } catch (e) {
    if (e instanceof ManualPaymentError) return { error: e.message };
    throw e;
  }
}

export async function markUnpaidAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("payments.view");
  const id = String(fd.get("id") ?? "");
  const back = String(fd.get("back") ?? "pending") === "booking" ? `/coordinator/bookings/${id}` : "/coordinator/pending";
  try {
    const r = await markBookingUnpaid(id, user);
    await audit(user, "booking.manual_unpaid_cancel", await ref(id));
    revalidatePath("/coordinator/pending");
    redirect(`${back}?done=${id}&result=unpaid&sent=${r?.status ?? "none"}`);
  } catch (e) {
    if (e instanceof ManualPaymentError) return { error: e.message };
    throw e;
  }
}
