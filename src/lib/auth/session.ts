import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/lib/db";
import { randomToken, sha256 } from "@/lib/crypto";
import { isProduction } from "@/lib/env";
import { clientIpFrom } from "@/lib/request";
import { permissionsFor, type Permission } from "./permissions";

export const SESSION_COOKIE = isProduction ? "__Host-ruqya_admin" : "ruqya_admin";
const SESSION_HOURS = 12;

export async function createSession(userId: string, mfaVerified: boolean) {
  const token = randomToken(32);
  const h = await headers();
  await db.insertInto("sessions").values({
    id: sha256(token), user_id: userId, mfa_verified: mfaVerified,
    expires_at: new Date(Date.now() + SESSION_HOURS * 3600_000), ip: clientIpFrom(h), user_agent: (h.get("user-agent") ?? "").slice(0, 200),
  }).execute();
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, secure: isProduction, sameSite: "strict", path: "/", maxAge: SESSION_HOURS * 3600,
  });
}

export async function destroySession() {
  const c = await cookies();
  const token = c.get(SESSION_COOKIE)?.value;
  if (token) await db.deleteFrom("sessions").where("id", "=", sha256(token)).execute();
  c.delete(SESSION_COOKIE);
}

export interface CurrentUser {
  id: string; name: string; email: string; role: "coordinator";
  totpEnabled: boolean; mfaVerified: boolean; permissions: Set<Permission>; sessionId: string;
}

export const getSessionUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const row = await db.selectFrom("sessions").innerJoin("users", "users.id", "sessions.user_id")
    .select(["sessions.id as sid", "sessions.expires_at", "sessions.mfa_verified", "users.id", "users.name", "users.email", "users.role",
      "users.totp_enabled", "users.is_active"])
    .where("sessions.id", "=", sha256(token)).executeTakeFirst();
  if (!row || row.expires_at < new Date() || !row.is_active) return null;
  return {
    id: row.id, name: row.name, email: row.email, role: row.role, totpEnabled: row.totp_enabled, mfaVerified: row.mfa_verified,
    permissions: permissionsFor(row.role), sessionId: row.sid,
  };
});

/**
 * التحقق الثنائي إلزامي للمنسقين في الإنتاج (COORDINATOR_REQUIRE_MFA=false يعطّله صراحة).
 * من لم يفعّله يُحوَّل إلى صفحة الأمان لتفعيله قبل الوصول لأي بيانات.
 */
export function mfaRequired() {
  const v = process.env.COORDINATOR_REQUIRE_MFA;
  return v ? v === "true" : isProduction;
}

/** للاستخدام في صفحات وإجراءات لوحة المنسق: يتحقق من الجلسة والمصادقة الثنائية والصلاحية. */
export async function requireUser(perm?: Permission, opts: { allowMfaSetup?: boolean } = {}): Promise<CurrentUser> {
  const u = await getSessionUser();
  if (!u) redirect("/coordinator/login");
  if (u.totpEnabled && !u.mfaVerified) redirect("/coordinator/login/mfa");
  if (!u.totpEnabled && mfaRequired() && !opts.allowMfaSetup) redirect("/coordinator/security?enroll=1");
  if (perm && !u.permissions.has(perm)) redirect("/coordinator?denied=1");
  return u;
}

export function can(u: CurrentUser, perm: Permission) { return u.permissions.has(perm); }
