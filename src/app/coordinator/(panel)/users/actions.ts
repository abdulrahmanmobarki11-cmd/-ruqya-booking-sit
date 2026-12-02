"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { hashPassword } from "@/lib/auth/password";
import { requireUser } from "@/lib/auth/session";
import type { ActionResult } from "@/components/ActionForm";

/** حسابات المنسقين — دور واحد بصلاحيات كاملة. */

export async function createUserAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireUser("users.manage");
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const name = String(fd.get("name") ?? "").trim().slice(0, 80);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !name) return { error: "بيانات غير صالحة" };
  const exists = await db.selectFrom("users").select("id").where("email", "=", email).executeTakeFirst();
  if (exists) return { error: "البريد مستخدم" };
  const temp = crypto.randomBytes(12).toString("base64url") + "9k";
  await db.insertInto("users").values({ email, name, role: "coordinator", password_hash: await hashPassword(temp) }).execute();
  await audit(me, "user.create", email);
  revalidatePath("/coordinator/users");
  return { ok: `أُنشئ الحساب. كلمة المرور المؤقتة (تظهر مرة واحدة، سلّمها بطريقة آمنة): ${temp}` };
}

async function activeCount() {
  const r = await db.selectFrom("users").select((eb) => eb.fn.countAll<string>().as("n")).where("is_active", "=", true).executeTakeFirstOrThrow();
  return Number(r.n);
}

export async function setActiveAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireUser("users.manage");
  const id = String(fd.get("id"));
  const active = fd.get("active") === "1";
  const target = await db.selectFrom("users").select(["email", "is_active"]).where("id", "=", id).executeTakeFirst();
  if (!target) return { error: "غير موجود" };
  if (!active && id === me.id) return { error: "لا يمكنك تعطيل حسابك" };
  if (!active && target.is_active && (await activeCount()) <= 1) return { error: "لا يمكن تعطيل آخر حساب مفعّل" };
  await db.updateTable("users").set({ is_active: active }).where("id", "=", id).execute();
  if (!active) await db.deleteFrom("sessions").where("user_id", "=", id).execute();
  await audit(me, active ? "user.enable" : "user.disable", target.email);
  revalidatePath("/coordinator/users");
  return { ok: active ? "فُعّل الحساب." : "عُطّل الحساب وأُنهيت جلساته." };
}

export async function resetUserAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireUser("users.manage");
  const id = String(fd.get("id"));
  const target = await db.selectFrom("users").select(["email"]).where("id", "=", id).executeTakeFirst();
  if (!target) return { error: "غير موجود" };
  const resetMfa = fd.get("resetMfa") === "1";
  const temp = crypto.randomBytes(12).toString("base64url") + "9k";
  await db.updateTable("users").set({
    password_hash: await hashPassword(temp), failed_logins: 0, locked_until: null,
    ...(resetMfa ? { totp_enabled: false, totp_secret_enc: null, recovery_codes: "[]" } : {}),
  }).where("id", "=", id).execute();
  await db.deleteFrom("sessions").where("user_id", "=", id).execute();
  await audit(me, "user.reset_password", target.email, { resetMfa });
  revalidatePath("/coordinator/users");
  return { ok: `أُعيد تعيين كلمة المرور. المؤقتة (مرة واحدة): ${temp}` };
}
