import "server-only";
import crypto from "node:crypto";
import { sql } from "kysely";
import { db } from "@/lib/db";
import { sha256 } from "@/lib/crypto";

/**
 * رموز استعادة التحقق الثنائي: 8 رموز تُعرض مرة واحدة عند التفعيل، وتُخزَّن بصماتها فقط.
 * كل رمز يُستخدم مرة واحدة بدل رمز التطبيق إذا فُقد الجوال.
 */
const ALPH = "abcdefghjkmnpqrstuvwxyz23456789";
export const normalizeRecovery = (c: string) => c.toLowerCase().replace(/[^a-z0-9]/g, "");
export const looksLikeRecovery = (c: string) => normalizeRecovery(c).length === 10 && !/^\d+$/.test(c.trim());

export function generateRecoveryCodes(n = 8): string[] {
  return Array.from({ length: n }, () => {
    const b = crypto.randomBytes(10);
    const s = [...b].map((x) => ALPH[x % ALPH.length]).join("");
    return `${s.slice(0, 5)}-${s.slice(5)}`;
  });
}

export async function storeRecoveryCodes(userId: string, codes: string[]) {
  await db.updateTable("users").set({ recovery_codes: JSON.stringify(codes.map((c) => sha256("rc:" + normalizeRecovery(c)))) })
    .where("id", "=", userId).execute();
}

/** يستهلك الرمز ذريًا (لا يُقبل مرتين حتى عند التزامن). */
export async function consumeRecoveryCode(userId: string, code: string): Promise<boolean> {
  const h = sha256("rc:" + normalizeRecovery(code));
  const r = await db.updateTable("users").set({ recovery_codes: sql`recovery_codes - ${h}::text` as unknown as string })
    .where("id", "=", userId).where(sql<boolean>`recovery_codes ? ${h}::text`).returning("id").executeTakeFirst();
  return Boolean(r);
}

export async function remainingRecoveryCodes(userId: string) {
  const r = await db.selectFrom("users").select("recovery_codes").where("id", "=", userId).executeTakeFirst();
  return (r?.recovery_codes ?? []).length;
}
