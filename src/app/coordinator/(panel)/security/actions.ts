"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { decrypt, encrypt } from "@/lib/crypto";
import { hashPassword, passwordProblems, verifyPassword } from "@/lib/auth/password";
import { requireUser } from "@/lib/auth/session";
import { generateTotpSecret, verifyTotp } from "@/lib/auth/totp";
import { getSetting, saveSetting } from "@/lib/settings";
import type { ActionResult } from "@/components/ActionForm";

const PENDING_COOKIE = "ruqya_totp_setup";

export async function changePasswordAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const u = await requireUser();
  const current = String(fd.get("current") ?? ""), next = String(fd.get("next") ?? "");
  const row = await db.selectFrom("users").select("password_hash").where("id", "=", u.id).executeTakeFirstOrThrow();
  if (!(await verifyPassword(current, row.password_hash))) return { error: "كلمة المرور الحالية غير صحيحة" };
  const p = passwordProblems(next); if (p) return { error: p };
  await db.updateTable("users").set({ password_hash: await hashPassword(next) }).where("id", "=", u.id).execute();
  await db.deleteFrom("sessions").where("user_id", "=", u.id).where("id", "!=", u.sessionId).execute();
  await audit(u, "user.change_password");
  return { ok: "تم تغيير كلمة المرور وإنهاء الجلسات الأخرى." };
}

export async function startTotpAction(_p?: ActionResult, _f?: FormData): Promise<ActionResult> {
  void _p; void _f;
  const u = await requireUser();
  const secret = generateTotpSecret();
  (await cookies()).set(PENDING_COOKIE, encrypt(`${u.id}:${secret}`), { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/coordinator", maxAge: 600 });
  revalidatePath("/coordinator/security");
  return { ok: "امسح الرمز في تطبيق المصادقة ثم أدخل الرمز المكوّن من 6 أرقام." };
}

export async function confirmTotpAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const u = await requireUser();
  const c = (await cookies()).get(PENDING_COOKIE)?.value;
  if (!c) return { error: "انتهت جلسة الإعداد، ابدأ من جديد" };
  const [uid, secret] = decrypt(c).split(":");
  if (uid !== u.id) return { error: "جلسة إعداد غير صالحة" };
  if (!verifyTotp(secret, String(fd.get("code") ?? "").trim())) return { error: "الرمز غير صحيح" };
  await db.updateTable("users").set({ totp_secret_enc: encrypt(secret), totp_enabled: true }).where("id", "=", u.id).execute();
  await db.updateTable("sessions").set({ mfa_verified: true }).where("id", "=", u.sessionId).execute();
  (await cookies()).delete({ name: PENDING_COOKIE, path: "/coordinator" });
  await audit(u, "user.mfa_enabled");
  revalidatePath("/coordinator/security");
  return { ok: "فُعّل التحقق الثنائي." };
}

export async function disableTotpAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const u = await requireUser();
  const row = await db.selectFrom("users").select(["totp_secret_enc", "password_hash"]).where("id", "=", u.id).executeTakeFirstOrThrow();
  if (!row.totp_secret_enc || !verifyTotp(decrypt(row.totp_secret_enc), String(fd.get("code") ?? ""))) return { error: "الرمز غير صحيح" };
  await db.updateTable("users").set({ totp_enabled: false, totp_secret_enc: null }).where("id", "=", u.id).execute();
  await audit(u, "user.mfa_disabled");
  revalidatePath("/coordinator/security");
  return { ok: "أُلغي التحقق الثنائي. يُنصح بإبقائه مفعّلًا." };
}

export async function saveSystemSettingsAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const u = await requireUser("security.manage");
  const ai = await getSetting("ai");
  const budget = String(fd.get("aiBudget") ?? "").trim();
  await saveSetting("ai", { ...ai, enabled: fd.get("aiEnabled") === "1", monthlyBudgetUsd: budget === "" ? null : Math.max(0, Number(budget) || 0) }, u.id);
  const retention = Math.min(365, Math.max(1, Number(fd.get("attachmentRetentionDays")) || 30));
  const anonymize = Math.max(0, Number(fd.get("anonymizeAfterDays")) || 0);
  await saveSetting("privacy", { storeRequestAttachments: fd.get("storeAttachments") === "1", attachmentRetentionDays: retention, anonymizeAfterDays: anonymize }, u.id);
  await audit(u, "settings.system", null, { aiEnabled: fd.get("aiEnabled") === "1", storeAttachments: fd.get("storeAttachments") === "1", anonymize });
  revalidatePath("/coordinator/security");
  return { ok: "حُفظت الإعدادات." };
}

export async function revokeSessionsAction(_p?: ActionResult, _f?: FormData): Promise<ActionResult> {
  void _p; void _f;
  const u = await requireUser();
  await db.deleteFrom("sessions").where("user_id", "=", u.id).where("id", "!=", u.sessionId).execute();
  await audit(u, "user.revoke_sessions");
  return { ok: "أُنهيت جلساتك الأخرى." };
}
