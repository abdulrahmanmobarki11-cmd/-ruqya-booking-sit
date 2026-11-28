"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import type { SiteContent } from "@/lib/content-defaults";
import { getSetting, saveSetting } from "@/lib/settings";
import type { ActionResult } from "@/components/ActionForm";

const FIELDS = ["serviceName", "intro", "howItWorks", "policy", "privacy", "contactText", "attendanceNotes",
  "aboutSheikh", "ruqyahMethod", "sessionInfo", "faq",
  "serviceNameEn", "introEn", "howItWorksEn", "policyEn", "privacyEn", "contactTextEn", "attendanceNotesEn",
  "aboutSheikhEn", "ruqyahMethodEn", "sessionInfoEn", "faqEn"] as const;

export async function saveDraftAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("content.edit");
  const draft = await getSetting("content_draft");
  const next: SiteContent = { ...draft };
  for (const f of FIELDS) next[f] = String(fd.get(f) ?? "").slice(0, 20000);
  if (!next.serviceName.trim()) return { error: "اسم الخدمة مطلوب" };
  await saveSetting("content_draft", next, user.id, "حفظ مسودة");
  await audit(user, "content.draft");
  revalidatePath("/coordinator/content");
  return { ok: "حُفظت المسودة. عاينها قبل النشر." };
}

export async function publishAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("content.publish");
  if (fd.get("reviewed") !== "1") return { error: "أكّد أنك عاينت المسودة قبل النشر" };
  const [draft, live] = await Promise.all([getSetting("content_draft"), getSetting("content")]);
  // «طبيعة الجلسة» جزء من شروط الحجز التي يوافق عليها العميل، فتغييرها يرفع إصدار السياسة.
  const policyChanged = (["policy", "privacy", "policyEn", "privacyEn", "sessionInfo", "sessionInfoEn"] as const).some((k) => draft[k] !== live[k]);
  const published: SiteContent = { ...draft, policyVersion: policyChanged ? String(Number(live.policyVersion || "0") + 1) : live.policyVersion };
  await saveSetting("content", published, user.id, `نشر${policyChanged ? ` — إصدار السياسة ${published.policyVersion}` : ""}`);
  await saveSetting("content_draft", published, user.id, "مزامنة المسودة بعد النشر");
  await audit(user, "content.publish", null, { policyVersion: published.policyVersion, policyChanged });
  revalidatePath("/", "layout");
  return { ok: policyChanged ? `نُشر المحتوى. تغيّرت السياسات فأصبح إصدارها ${published.policyVersion}، وسيوافق العملاء الجدد عليه.` : "نُشر المحتوى." };
}

export async function restoreContentAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser("content.edit");
  const v = await db.selectFrom("settings_versions").select(["value", "key"]).where("id", "=", String(fd.get("versionId"))).executeTakeFirst();
  if (!v || (v.key !== "content" && v.key !== "content_draft")) return { error: "نسخة غير صالحة" };
  await saveSetting("content_draft", v.value as SiteContent, user.id, "استعادة نسخة سابقة إلى المسودة");
  await audit(user, "content.restore_to_draft");
  revalidatePath("/coordinator/content");
  return { ok: "استُعيدت النسخة إلى المسودة. عاينها ثم انشرها إن رغبت." };
}
