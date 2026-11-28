import "server-only";
import { db } from "@/lib/db";
import { clientIp } from "@/lib/request";

/** سجل تدقيق للإجراءات الحساسة. لا تُمرَّر إليه كلمات مرور أو أسرار أو بيانات دفع. */
export async function audit(user: { id: string; name: string } | null, action: string, target?: string | null, details?: Record<string, unknown>) {
  let ip: string | null = null;
  try { ip = await clientIp(); } catch { /* خارج سياق طلب */ }
  await db.insertInto("audit_log").values({
    user_id: user?.id ?? null, user_name: user?.name ?? null, action, target: target ?? null,
    details: details ? JSON.stringify(details) : null, ip,
  }).execute();
}
