"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { hashPassword } from "@/lib/auth/password";
import { requireUser } from "@/lib/auth/session";
import { GRANTABLE } from "@/lib/auth/permissions";
import type { ActionResult } from "@/components/ActionForm";

const ROLES = ["admin", "coordinator", "viewer"] as const;

export async function createUserAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireUser("users.manage");
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const name = String(fd.get("name") ?? "").trim().slice(0, 80);
  const role = String(fd.get("role")) as (typeof ROLES)[number];
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !name || !ROLES.includes(role)) return { error: "بيانات غير صالحة" };
  if (role === "admin" && me.role !== "admin") return { error: "فقط المدير يضيف مديرًا" };
  const exists = await db.selectFrom("users").select("id").where("email", "=", email).executeTakeFirst();
  if (exists) return { error: "البريد مستخدم" };
  const temp = crypto.randomBytes(12).toString("base64url") + "9k";
  await db.insertInto("users").values({ email, name, role, password_hash: await hashPassword(temp) }).execute();
  await audit(me, "user.create", email, { role });
  revalidatePath("/admin/users");
  return { ok: `أُنشئ المستخدم. كلمة المرور المؤقتة (تظهر مرة واحدة، سلّمها له بطريقة آمنة): ${temp}` };
}

export async function updateUserAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireUser("users.manage");
  const id = String(fd.get("id"));
  const target = await db.selectFrom("users").select(["id", "email", "role"]).where("id", "=", id).executeTakeFirst();
  if (!target) return { error: "غير موجود" };
  const role = String(fd.get("role")) as (typeof ROLES)[number];
  if (!ROLES.includes(role)) return { error: "دور غير صالح" };
  if ((role === "admin" || target.role === "admin") && me.role !== "admin") return { error: "تعديل المديرين للمدير فقط" };
  if (id === me.id && role !== "admin" && me.role === "admin") {
    const admins = await db.selectFrom("users").select((eb) => eb.fn.countAll<string>().as("n")).where("role", "=", "admin").where("is_active", "=", true).executeTakeFirstOrThrow();
    if (Number(admins.n) <= 1) return { error: "لا يمكن إزالة آخر مدير" };
  }
  const extra = fd.getAll("extra").map(String).filter((p) => (GRANTABLE as string[]).includes(p));
  if (extra.some((p) => p === "security.manage" || p === "users.manage") && me.role !== "admin") return { error: "منح صلاحيات الأمان للمدير فقط" };
  const active = fd.get("active") === "1";
  if (id === me.id && !active) return { error: "لا يمكنك تعطيل حسابك" };
  await db.updateTable("users").set({ role, extra_permissions: role === "admin" ? [] : extra, is_active: active }).where("id", "=", id).execute();
  if (!active) await db.deleteFrom("sessions").where("user_id", "=", id).execute();
  await audit(me, "user.update", target.email, { role, extra, active });
  revalidatePath("/admin/users");
  return { ok: "حُفظت التغييرات." };
}

export async function resetUserAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireUser("users.manage");
  const id = String(fd.get("id"));
  const target = await db.selectFrom("users").select(["email", "role"]).where("id", "=", id).executeTakeFirst();
  if (!target) return { error: "غير موجود" };
  if (target.role === "admin" && me.role !== "admin") return { error: "للمدير فقط" };
  const temp = crypto.randomBytes(12).toString("base64url") + "9k";
  await db.updateTable("users").set({ password_hash: await hashPassword(temp), totp_enabled: fd.get("resetMfa") === "1" ? false : undefined,
    totp_secret_enc: fd.get("resetMfa") === "1" ? null : undefined, failed_logins: 0, locked_until: null }).where("id", "=", id).execute();
  await db.deleteFrom("sessions").where("user_id", "=", id).execute();
  await audit(me, "user.reset_password", target.email, { resetMfa: fd.get("resetMfa") === "1" });
  revalidatePath("/admin/users");
  return { ok: `أُعيد تعيين كلمة المرور. المؤقتة (مرة واحدة): ${temp}` };
}
