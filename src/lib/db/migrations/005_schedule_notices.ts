import { sql, type Kysely } from "kysely";

/** ملخص أسبوعي لتغيّر مواقيت الأذان (أم القرى) وأوقات الحالات، لإشعار المنسق. */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE schedule_notices (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      week_start date NOT NULL UNIQUE,
      has_changes boolean NOT NULL,
      summary text NOT NULL,
      details jsonb NOT NULL,
      read_at timestamptz,
      read_by uuid REFERENCES users(id) ON DELETE SET NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
    ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
      CHECK (kind IN ('confirmation','reminder','manual','cancellation','payment_request','schedule_update'));
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP TABLE IF EXISTS schedule_notices;`.execute(db);
}
