import "server-only";
import { NextResponse } from "next/server";
import { getSessionUser, type CurrentUser } from "./session";
import type { Permission } from "./permissions";

/** للمسارات البرمجية: يعيد المستخدم أو استجابة خطأ (بدل إعادة التوجيه). */
export async function apiUser(perm: Permission): Promise<CurrentUser | NextResponse> {
  const u = await getSessionUser();
  if (!u || (u.totpEnabled && !u.mfaVerified)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!u.permissions.has(perm)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  return u;
}
