import { sql, type Kysely } from "kysely";

/**
 * - طلب حجز واحد لعدة مرضى (مواعيد متتالية، رقم جوال واحد، تحويل واحد).
 * - إيصالات التحويل (PDF) مع نتيجة الفحص الآلي المبدئي.
 * - ملاحظة الحالة لكل زيارة (مشفّرة، للمنسق فقط).
 * الحجوزات القائمة لا تتغير (group_id فارغ = حجز فردي قديم).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE booking_groups (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      lead_reference text NOT NULL UNIQUE,
      contact_phone text NOT NULL,
      lang text NOT NULL DEFAULT 'ar' CHECK (lang IN ('ar','en')),
      patient_count int NOT NULL CHECK (patient_count BETWEEN 1 AND 10),
      total_halalas int NOT NULL CHECK (total_halalas >= 0),
      payment_due_at timestamptz,
      -- رمز صفحة الطلب مشفّرًا: ليُدرج المنسق رابط رفع الإيصال في رسالة الدفع
      access_token_enc text,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE bookings ADD COLUMN group_id uuid REFERENCES booking_groups(id);
    CREATE INDEX bookings_group_idx ON bookings(group_id);
    ALTER TABLE bookings ADD COLUMN case_note_enc text;
    ALTER TABLE bookings ADD COLUMN case_note_at timestamptz;
    ALTER TABLE bookings ADD COLUMN case_note_by uuid REFERENCES users(id);

    CREATE TABLE payment_receipts (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      booking_id uuid NOT NULL REFERENCES bookings(id),
      file_path text NOT NULL,
      file_sha256 text NOT NULL,
      size_bytes int NOT NULL,
      uploaded_by text NOT NULL CHECK (uploaded_by IN ('customer','coordinator')),
      uploaded_by_user uuid REFERENCES users(id),
      verdict text NOT NULL CHECK (verdict IN ('pass','review','fail','unreadable')),
      checks jsonb NOT NULL,
      extracted jsonb NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX payment_receipts_booking_idx ON payment_receipts(booking_id);
    CREATE INDEX payment_receipts_sha_idx ON payment_receipts(file_sha256);
  `.execute(db);
}
export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP TABLE IF EXISTS payment_receipts;
    ALTER TABLE bookings DROP COLUMN IF EXISTS group_id, DROP COLUMN IF EXISTS case_note_enc, DROP COLUMN IF EXISTS case_note_at, DROP COLUMN IF EXISTS case_note_by;
    DROP TABLE IF EXISTS booking_groups;
  `.execute(db);
}
