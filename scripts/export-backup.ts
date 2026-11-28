import "./load-env";
import fs from "node:fs/promises";
import path from "node:path";
import { sql } from "kysely";
import { db, closeDb } from "../src/lib/db";

/**
 * تصدير احتياطي منطقي (JSON) لكل الجداول عدا الجلسات وحدود المعدل.
 * لا يغني عن النسخ الاحتياطي لدى مزوّد قاعدة البيانات أو pg_dump — راجع README.
 *   npm run backup:export -- ./storage/backups
 */
const TABLES = ["users", "settings", "settings_versions", "open_days", "vacations", "closures", "announcements", "bookings", "booking_events",
  "payments", "payment_events", "refunds", "customer_requests", "notifications", "audit_log", "improvements", "ai_usage"];

async function main() {
  const dir = path.resolve(process.argv[2] ?? "./storage/backups");
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const out: Record<string, unknown[]> = {};
  for (const t of TABLES) {
    const r = await sql<Record<string, unknown>>`SELECT * FROM ${sql.table(t)}`.execute(db);
    out[t] = t === "users" ? r.rows.map(({ password_hash, totp_secret_enc, ...rest }) => { void password_hash; void totp_secret_enc; return rest; }) : r.rows;
  }
  const file = path.join(dir, `backup-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  await fs.writeFile(file, JSON.stringify({ exportedAt: new Date().toISOString(), tables: out }), { mode: 0o600 });
  console.log(`حُفظ: ${file}\nتنبيه: الملف يحتوي بيانات عملاء — خزّنه مشفّرًا وبصلاحيات محدودة.`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(closeDb);
