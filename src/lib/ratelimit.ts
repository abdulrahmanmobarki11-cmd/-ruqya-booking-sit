import "server-only";
import { sql } from "kysely";
import { db } from "@/lib/db";

/**
 * محدّد معدل في قاعدة البيانات (يعمل مع أكثر من نسخة من الخادم).
 * نافذة ثابتة: يعيد true إن كان الطلب مسموحًا.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const res = await sql<{ count: number }>`
    INSERT INTO rate_limits (key, window_start, count) VALUES (${key}, now(), 1)
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN rate_limits.window_start < now() - make_interval(secs => ${windowSeconds}) THEN 1 ELSE rate_limits.count + 1 END,
      window_start = CASE WHEN rate_limits.window_start < now() - make_interval(secs => ${windowSeconds}) THEN now() ELSE rate_limits.window_start END
    RETURNING count`.execute(db);
  return (res.rows[0]?.count ?? 0) <= limit;
}

export async function cleanupRateLimits() {
  await db.deleteFrom("rate_limits").where("window_start", "<", new Date(Date.now() - 86400_000)).execute();
}
