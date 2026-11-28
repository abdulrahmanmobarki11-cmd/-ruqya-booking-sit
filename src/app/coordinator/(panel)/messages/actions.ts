"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { saveSetting } from "@/lib/settings";
import type { ActionResult } from "@/components/ActionForm";

export async function saveTemplatesAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("messages.manage");
  const t = {
    confirmation: String(fd.get("confirmation") ?? "").slice(0, 1000),
    reminder: String(fd.get("reminder") ?? "").slice(0, 1000),
    customerWhatsapp: String(fd.get("customerWhatsapp") ?? "").slice(0, 500),
    paymentRequest: String(fd.get("paymentRequest") ?? "").slice(0, 1500),
    cancelledUnpaid: String(fd.get("cancelledUnpaid") ?? "").slice(0, 1000),
    confirmationEn: String(fd.get("confirmationEn") ?? "").slice(0, 1000),
    reminderEn: String(fd.get("reminderEn") ?? "").slice(0, 1000),
    paymentRequestEn: String(fd.get("paymentRequestEn") ?? "").slice(0, 1500),
    cancelledUnpaidEn: String(fd.get("cancelledUnpaidEn") ?? "").slice(0, 1000),
  };
  if (!t.confirmation.includes("{reference}") || !t.confirmationEn.includes("{reference}")) return { error: "قالبا التأكيد (العربي والإنجليزي) يجب أن يحتويا {reference}" };
  await saveSetting("templates", t, user.id);
  await audit(user, "settings.templates");
  revalidatePath("/coordinator/messages");
  return { ok: "حُفظت القوالب." };
}
