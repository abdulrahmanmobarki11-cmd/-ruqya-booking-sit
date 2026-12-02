import { sql, type Kysely } from "kysely";

/** لغة العميل لكل حجز (تُرسل رسائله بها)، ونسخة إنجليزية اختيارية من الإعلانات. */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE bookings ADD COLUMN lang text NOT NULL DEFAULT 'ar' CHECK (lang IN ('ar','en'));
    ALTER TABLE announcements ADD COLUMN title_en text;
    ALTER TABLE announcements ADD COLUMN body_en text;
  `.execute(db);
}
export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE bookings DROP COLUMN IF EXISTS lang; ALTER TABLE announcements DROP COLUMN IF EXISTS title_en, DROP COLUMN IF EXISTS body_en;`.execute(db);
}
