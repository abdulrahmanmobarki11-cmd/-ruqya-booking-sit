import { sql } from "kysely";
import { closeDb, getDb } from "@/lib/db";
import { migrateToLatest } from "@/lib/db/migrate";

export const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgres://ruqya:ruqya_dev@localhost:5432/ruqya_test";

export async function setupTestDb() {
  process.env.DATABASE_URL = TEST_DB;
  process.env.PAYMENT_PROVIDER = "mock";
  process.env.MOCK_WEBHOOK_SECRET = "test-secret";
  process.env.APP_URL = "http://localhost:3999";
  process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
  await migrateToLatest();
}

export async function resetTables() {
  await sql`TRUNCATE bookings, booking_events, payments, payment_events, refunds, customer_requests, notifications, open_days, vacations,
    closures, announcements, patients, booking_groups, payment_receipts, settings, settings_versions, rate_limits, mock_provider_invoices, audit_log RESTART IDENTITY CASCADE`.execute(getDb());
}

export { closeDb };
