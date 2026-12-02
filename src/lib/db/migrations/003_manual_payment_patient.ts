import { sql, type Kysely } from "kysely";

/**
 * - بيانات المريض المطلوبة: العمر ورقم الهوية/الإقامة (مشفّر، مع بصمة HMAC للبحث).
 * - الدفع اليدوي بالتحويل البنكي: مهلة سداد يتابعها المنسق (payment_due_at) دون إلغاء آلي افتراضيًا.
 * - أنواع رسائل جديدة: طلب الدفع والإلغاء.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE bookings ADD COLUMN patient_age int CHECK (patient_age BETWEEN 0 AND 120);
    ALTER TABLE bookings ADD COLUMN national_id_enc text;
    ALTER TABLE bookings ADD COLUMN national_id_hash text;
    ALTER TABLE bookings ADD COLUMN payment_due_at timestamptz;
    CREATE INDEX bookings_national_id_hash_idx ON bookings(national_id_hash);
    ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
    ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN ('confirmation','reminder','manual','cancellation','payment_request'));
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE bookings DROP COLUMN IF EXISTS patient_age, DROP COLUMN IF EXISTS national_id_enc,
      DROP COLUMN IF EXISTS national_id_hash, DROP COLUMN IF EXISTS payment_due_at;
  `.execute(db);
}
