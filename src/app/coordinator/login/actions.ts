"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { decrypt } from "@/lib/crypto";
import { verifyPassword } from "@/lib/auth/password";
import { createSession, destroySession, getSessionUser } from "@/lib/auth/session";
import { verifyTotp } from "@/lib/auth/totp";
import { consumeRecoveryCode, looksLikeRecovery } from "@/lib/auth/recovery";
import { sha256 } from "@/lib/crypto";
import { rateLimit } from "@/lib/ratelimit";
import { clientIp } from "@/lib/request";

const GENERIC = "بيانات الدخول غير صحيحة";
const MAX_FAILS = 5;
const LOCK_MINUTES = 15;

export async function loginAction(_: unknown, formData: FormData): Promise<{ error: string } | undefined> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase().slice(0, 200);
  const password = String(formData.get("password") ?? "").slice(0, 200);
  const ip = await clientIp();
  if (!(await rateLimit(`login-ip:${ip}`, 20, 900)) || !(await rateLimit(`login-email:${email}`, 10, 900))) {
    return { error: "محاولات كثيرة. انتظر 15 دقيقة ثم حاول مجددًا." };
  }
  const user = await db.selectFrom("users").selectAll().where("email", "=", email).executeTakeFirst();
  if (!user || !user.is_active) {
    // يُسجَّل بصمة البريد لا البريد نفسه
    await audit(null, "login_failed_unknown", sha256("email:" + email).slice(0, 16));
    await verifyPassword(password, "scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA==$" + "A".repeat(86) + "==").catch(() => false); // توحيد زمن الاستجابة
    return { error: GENERIC };
  }
  if (user.locked_until && user.locked_until > new Date()) return { error: "الحساب مقفل مؤقتًا بسبب محاولات فاشلة. حاول لاحقًا." };
  const ok = await verifyPassword(password, user.password_hash);
  if (!ok) {
    const fails = user.failed_logins + 1;
    await db.updateTable("users").set({
      failed_logins: fails >= MAX_FAILS ? 0 : fails,
      locked_until: fails >= MAX_FAILS ? new Date(Date.now() + LOCK_MINUTES * 60000) : null,
    }).where("id", "=", user.id).execute();
    await audit({ id: user.id, name: user.name }, "login_failed", null, { locked: fails >= MAX_FAILS });
    return { error: GENERIC };
  }
  await db.updateTable("users").set({ failed_logins: 0, locked_until: null, last_login_at: new Date() }).where("id", "=", user.id).execute();
  await createSession(user.id, !user.totp_enabled);
  await audit({ id: user.id, name: user.name }, user.totp_enabled ? "login_password_ok_mfa_pending" : "login");
  redirect(user.totp_enabled ? "/coordinator/login/mfa" : "/coordinator");
}

export async function mfaAction(_: unknown, formData: FormData): Promise<{ error: string } | undefined> {
  const u = await getSessionUser();
  if (!u) redirect("/coordinator/login");
  const code = String(formData.get("code") ?? "").replace(/\s/g, "").slice(0, 20);
  if (!(await rateLimit(`mfa:${u.id}`, 6, 600))) return { error: "محاولات كثيرة. انتظر 10 دقائق." };
  const row = await db.selectFrom("users").select("totp_secret_enc").where("id", "=", u.id).executeTakeFirstOrThrow();
  if (looksLikeRecovery(code)) {
    if (!(await consumeRecoveryCode(u.id, code))) {
      await audit({ id: u.id, name: u.name }, "mfa_recovery_failed");
      return { error: "الرمز غير صحيح" };
    }
    await audit({ id: u.id, name: u.name }, "mfa_recovery_used");
  } else if (!row.totp_secret_enc || !verifyTotp(decrypt(row.totp_secret_enc), code)) {
    await audit({ id: u.id, name: u.name }, "mfa_failed");
    return { error: "الرمز غير صحيح" };
  }
  await db.updateTable("sessions").set({ mfa_verified: true }).where("id", "=", u.sessionId).execute();
  await audit({ id: u.id, name: u.name }, "login");
  redirect("/coordinator");
}

export async function logoutAction() {
  const u = await getSessionUser();
  if (u) await audit({ id: u.id, name: u.name }, "logout");
  await destroySession();
  redirect("/coordinator/login");
}
