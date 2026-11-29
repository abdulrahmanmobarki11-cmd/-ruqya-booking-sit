import { sql, type Kysely } from "kysely";

/**
 * - مراحل الدفع بالتحويل: بانتظار التحويل ← بانتظار رفع الإيصال ← الإيصال مرفوع ← (مرفوض: إعادة رفع).
 *   التأكيد والإلغاء يبقيان في bookings.status كما هما.
 * - بيانات الإيصال التي يدخلها العميل (اسم المحوّل، تاريخ الحوالة، الإقرار) ونتيجة مراجعة المنسق.
 * - رموز استعادة للتحقق الثنائي (مجزأة فقط).
 * الحجوزات القائمة لا تتغير حالتها؛ تُعطى المرحلة المناسبة فقط.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE bookings ADD COLUMN payment_stage text
      CHECK (payment_stage IN ('awaiting_transfer','awaiting_receipt','receipt_submitted','receipt_rejected'));
    UPDATE bookings b SET payment_stage = CASE
        WHEN EXISTS (SELECT 1 FROM payment_receipts r
                     JOIN bookings lead ON lead.id = r.booking_id
                     WHERE lead.id = b.id OR (b.group_id IS NOT NULL AND lead.group_id = b.group_id))
        THEN 'receipt_submitted' ELSE 'awaiting_transfer' END
      WHERE b.status = 'pending_payment';

    ALTER TABLE payment_receipts ADD COLUMN payer_name text;
    ALTER TABLE payment_receipts ADD COLUMN transfer_date date;
    ALTER TABLE payment_receipts ADD COLUMN mime text NOT NULL DEFAULT 'application/pdf';
    ALTER TABLE payment_receipts ADD COLUMN acknowledged boolean NOT NULL DEFAULT false;
    ALTER TABLE payment_receipts ADD COLUMN review_status text NOT NULL DEFAULT 'pending'
      CHECK (review_status IN ('pending','accepted','rejected','superseded'));
    ALTER TABLE payment_receipts ADD COLUMN review_reason text;
    ALTER TABLE payment_receipts ADD COLUMN reviewed_by uuid REFERENCES users(id);
    ALTER TABLE payment_receipts ADD COLUMN reviewed_at timestamptz;
    ALTER TABLE payment_receipts DROP CONSTRAINT payment_receipts_verdict_check;
    ALTER TABLE payment_receipts ADD CONSTRAINT payment_receipts_verdict_check CHECK (verdict IN ('pass','review','fail','unreadable','manual'));

    ALTER TABLE users ADD COLUMN recovery_codes jsonb NOT NULL DEFAULT '[]'::jsonb;
  `.execute(db);
}
export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE users DROP COLUMN IF EXISTS recovery_codes;
    ALTER TABLE payment_receipts DROP COLUMN IF EXISTS payer_name, DROP COLUMN IF EXISTS transfer_date, DROP COLUMN IF EXISTS mime,
      DROP COLUMN IF EXISTS acknowledged, DROP COLUMN IF EXISTS review_status, DROP COLUMN IF EXISTS review_reason,
      DROP COLUMN IF EXISTS reviewed_by, DROP COLUMN IF EXISTS reviewed_at;
    ALTER TABLE bookings DROP COLUMN IF EXISTS payment_stage;
  `.execute(db);
}
