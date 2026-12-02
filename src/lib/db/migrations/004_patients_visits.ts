import { sql, type Kysely } from "kysely";

/**
 * ملف المريض (يُعرَّف برقم الهوية/الإقامة عبر بصمته)، وتفضيلات الشيخ والخصم والاستثناءات،
 * وكشف الحضور وتنظيم الدخول لكل موعد.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE patients (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      national_id_hash text NOT NULL UNIQUE,
      national_id_enc text NOT NULL,
      name text NOT NULL,
      phone text NOT NULL,
      age int,
      -- مفتاح الفترة التي يفضّل الشيخ زيارة المريض فيها (مثل isha) — إرشادي للعميل فقط
      preferred_period text,
      -- خصم بالهللات (3000–5000)؛ يفرض فاصل 30 يومًا ما لم يُحدَّد استثناء
      discount_halalas int NOT NULL DEFAULT 0 CHECK (discount_halalas = 0 OR discount_halalas BETWEEN 3000 AND 5000),
      -- استثناء الفاصل بين الزيارات بالأيام (null = القاعدة العامة)
      min_gap_days int CHECK (min_gap_days IS NULL OR min_gap_days BETWEEN 1 AND 365),
      -- السماح بحجز واحد خارج القاعدة (يُستهلك عند الحجز)
      allow_once boolean NOT NULL DEFAULT false,
      notes text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      updated_by uuid REFERENCES users(id) ON DELETE SET NULL
    );

    ALTER TABLE bookings ADD COLUMN patient_id uuid REFERENCES patients(id) ON DELETE SET NULL;
    ALTER TABLE bookings ADD COLUMN discount_halalas int NOT NULL DEFAULT 0;
    -- كشف اليوم: car = وصل وينتظر في سيارته، hall = في الصالة، sheikh = عند الشيخ، done = انتهى
    ALTER TABLE bookings ADD COLUMN visit_stage text CHECK (visit_stage IN ('car','hall','sheikh','done'));
    ALTER TABLE bookings ADD COLUMN arrived_at timestamptz;
    ALTER TABLE bookings ADD COLUMN hall_at timestamptz;
    ALTER TABLE bookings ADD COLUMN sheikh_at timestamptz;
    ALTER TABLE bookings ADD COLUMN done_at timestamptz;
    ALTER TABLE bookings ADD COLUMN cancelled_at timestamptz;
    CREATE INDEX bookings_patient_idx ON bookings(patient_id, day);

    -- ربط الحجوزات الموجودة بملفات مرضى (أحدث بيانات لكل رقم هوية)
    INSERT INTO patients (national_id_hash, national_id_enc, name, phone, age, created_at)
    SELECT DISTINCT ON (national_id_hash) national_id_hash, national_id_enc, customer_name, customer_phone, patient_age, created_at
    FROM bookings WHERE national_id_hash IS NOT NULL AND national_id_enc IS NOT NULL
    ORDER BY national_id_hash, created_at DESC
    ON CONFLICT (national_id_hash) DO NOTHING;
    UPDATE bookings b SET patient_id = p.id FROM patients p WHERE b.national_id_hash = p.national_id_hash;
    UPDATE bookings SET cancelled_at = updated_at WHERE status = 'cancelled' AND cancelled_at IS NULL;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE bookings DROP COLUMN IF EXISTS patient_id, DROP COLUMN IF EXISTS discount_halalas, DROP COLUMN IF EXISTS visit_stage,
      DROP COLUMN IF EXISTS arrived_at, DROP COLUMN IF EXISTS hall_at, DROP COLUMN IF EXISTS sheikh_at, DROP COLUMN IF EXISTS done_at,
      DROP COLUMN IF EXISTS cancelled_at;
    DROP TABLE IF EXISTS patients;
  `.execute(db);
}
