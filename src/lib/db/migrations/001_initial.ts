import { sql, type Kysely } from "kysely";

/**
 * المخطط الأولي. مكتوب بـ SQL صريح ليكون قابلًا للنقل إلى أي خادم PostgreSQL (14+).
 * منع الحجز المزدوج مضمون على مستوى قاعدة البيانات عبر قيد EXCLUDE على نطاق وقت الموعد.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE EXTENSION IF NOT EXISTS pgcrypto;

    CREATE TABLE users (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      email text NOT NULL UNIQUE,
      name text NOT NULL,
      password_hash text NOT NULL,
      role text NOT NULL CHECK (role IN ('admin','coordinator','viewer')),
      extra_permissions text[] NOT NULL DEFAULT '{}',
      totp_secret_enc text,
      totp_enabled boolean NOT NULL DEFAULT false,
      is_active boolean NOT NULL DEFAULT true,
      failed_logins int NOT NULL DEFAULT 0,
      locked_until timestamptz,
      last_login_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE sessions (
      id text PRIMARY KEY,               -- SHA-256 لرمز الجلسة، الرمز نفسه لا يُخزَّن
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      mfa_verified boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now(),
      expires_at timestamptz NOT NULL,
      ip text,
      user_agent text
    );
    CREATE INDEX sessions_user_idx ON sessions(user_id);

    CREATE TABLE settings (
      key text PRIMARY KEY,
      value jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now(),
      updated_by uuid REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE settings_versions (
      id bigserial PRIMARY KEY,
      key text NOT NULL,
      value jsonb NOT NULL,
      note text,
      changed_by uuid REFERENCES users(id) ON DELETE SET NULL,
      changed_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX settings_versions_key_idx ON settings_versions(key, changed_at DESC);

    CREATE TABLE open_days (
      day date PRIMARY KEY,
      note text,
      opened_by uuid REFERENCES users(id) ON DELETE SET NULL,
      opened_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE vacations (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      start_date date NOT NULL,
      end_date date NOT NULL,
      title text NOT NULL,
      created_by uuid REFERENCES users(id) ON DELETE SET NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      CHECK (end_date >= start_date)
    );

    CREATE TABLE closures (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      kind text NOT NULL CHECK (kind IN ('period','slot')),
      day date NOT NULL,
      period_key text,
      slot_start timestamptz,
      reason text NOT NULL,
      created_by uuid REFERENCES users(id) ON DELETE SET NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX closures_day_idx ON closures(day);

    CREATE TABLE announcements (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      title text NOT NULL,
      body text NOT NULL,
      vacation_id uuid REFERENCES vacations(id) ON DELETE SET NULL,
      is_visible boolean NOT NULL DEFAULT true,
      show_from timestamptz,
      show_until timestamptz,
      hide_mode text NOT NULL DEFAULT 'manual' CHECK (hide_mode IN ('manual','vacation_end','return_day')),
      created_by uuid REFERENCES users(id) ON DELETE SET NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE bookings (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      reference text NOT NULL UNIQUE,
      access_token_hash text NOT NULL,
      customer_name text NOT NULL,
      customer_phone text NOT NULL,
      day date NOT NULL,
      slot_start timestamptz NOT NULL,
      slot_end timestamptz NOT NULL,
      period_key text NOT NULL,
      price_halalas int NOT NULL CHECK (price_halalas >= 0),
      currency text NOT NULL DEFAULT 'SAR',
      status text NOT NULL CHECK (status IN ('pending_payment','confirmed','reschedule_requested','refund_requested','cancelled','no_show','completed')),
      payment_status text NOT NULL CHECK (payment_status IN ('pending','paid','failed','refunded','partially_refunded','refund_pending')),
      hold_expires_at timestamptz,
      cancel_reason text,
      terms_version text NOT NULL,
      consent_at timestamptz NOT NULL,
      needs_review boolean NOT NULL DEFAULT false,
      review_note text,
      reminder_sent_at timestamptz,
      anonymized_at timestamptz,
      is_demo boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now(),
      confirmed_at timestamptz,
      updated_at timestamptz NOT NULL DEFAULT now(),
      CHECK (slot_end > slot_start),
      -- منع التداخل: لا يمكن لحجزين نشطين أن يتقاطعا زمنيًا، حتى لو تغيّرت شبكة المواعيد.
      CONSTRAINT bookings_no_overlap EXCLUDE USING gist (
        tstzrange(slot_start, slot_end, '[)') WITH &&
      ) WHERE (status IN ('pending_payment','confirmed','reschedule_requested','refund_requested','no_show','completed'))
    );
    CREATE INDEX bookings_day_idx ON bookings(day);
    CREATE INDEX bookings_phone_idx ON bookings(customer_phone);
    CREATE INDEX bookings_status_idx ON bookings(status);

    CREATE TABLE booking_events (
      id bigserial PRIMARY KEY,
      booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
      type text NOT NULL,
      from_status text,
      to_status text,
      actor_type text NOT NULL CHECK (actor_type IN ('system','customer','user','provider')),
      actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
      actor_name text,
      note text,
      data jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX booking_events_booking_idx ON booking_events(booking_id, created_at);

    CREATE TABLE payments (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
      provider text NOT NULL,
      provider_ref text NOT NULL,            -- رقم الفاتورة/الجلسة لدى المزوّد
      provider_payment_id text,              -- رقم عملية الدفع لدى المزوّد
      amount_halalas int NOT NULL,
      refunded_halalas int NOT NULL DEFAULT 0,
      currency text NOT NULL DEFAULT 'SAR',
      status text NOT NULL CHECK (status IN ('pending','paid','failed','refunded','partially_refunded','refund_pending')),
      method text,                           -- نوع وسيلة الدفع فقط (مثل mada) — لا بيانات بطاقة
      provider_status text,
      checkout_url text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (provider, provider_ref)
    );
    CREATE INDEX payments_booking_idx ON payments(booking_id);

    CREATE TABLE payment_events (
      id bigserial PRIMARY KEY,
      provider text NOT NULL,
      event_id text,
      event_type text,
      provider_ref text,
      authentic boolean NOT NULL,
      outcome text,
      received_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (provider, event_id)
    );

    CREATE TABLE refunds (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      payment_id uuid NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
      amount_halalas int NOT NULL CHECK (amount_halalas > 0),
      status text NOT NULL CHECK (status IN ('pending','succeeded','failed')),
      provider_refund_id text,
      note text,
      executed_by uuid REFERENCES users(id) ON DELETE SET NULL,
      error text,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE customer_requests (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
      type text NOT NULL CHECK (type IN ('reschedule','refund')),
      channel text NOT NULL DEFAULT 'whatsapp',
      received_at timestamptz NOT NULL,
      timing text NOT NULL CHECK (timing IN ('on_time','late','after_appointment')),
      confirmation_seen boolean NOT NULL DEFAULT false,
      attachment_path text,
      attachment_mime text,
      attachment_expires_at timestamptz,
      status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
      customer_note text,
      decision_note text,
      decided_by uuid REFERENCES users(id) ON DELETE SET NULL,
      decided_by_name text,
      decided_at timestamptz,
      exception_granted boolean NOT NULL DEFAULT false,
      created_by uuid REFERENCES users(id) ON DELETE SET NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX customer_requests_status_idx ON customer_requests(status);

    CREATE TABLE notifications (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      booking_id uuid REFERENCES bookings(id) ON DELETE CASCADE,
      kind text NOT NULL CHECK (kind IN ('confirmation','reminder','manual')),
      channel text NOT NULL DEFAULT 'whatsapp',
      status text NOT NULL CHECK (status IN ('sent','failed','pending_setup')),
      body text NOT NULL,
      provider_message_id text,
      error text,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX notifications_booking_idx ON notifications(booking_id);

    CREATE TABLE audit_log (
      id bigserial PRIMARY KEY,
      user_id uuid REFERENCES users(id) ON DELETE SET NULL,
      user_name text,
      action text NOT NULL,
      target text,
      details jsonb,
      ip text,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX audit_log_created_idx ON audit_log(created_at DESC);

    CREATE TABLE rate_limits (
      key text PRIMARY KEY,
      window_start timestamptz NOT NULL,
      count int NOT NULL
    );

    CREATE TABLE improvements (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      title text NOT NULL,
      problem text NOT NULL,
      evidence text NOT NULL,
      proposal text NOT NULL,
      expected_impact text NOT NULL,
      risks text NOT NULL,
      source text NOT NULL CHECK (source IN ('user','rules','ai')),
      status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','in_review','accepted','rejected','implemented')),
      created_by uuid REFERENCES users(id) ON DELETE SET NULL,
      decided_by uuid REFERENCES users(id) ON DELETE SET NULL,
      decided_by_name text,
      decided_at timestamptz,
      decision_note text,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE ai_usage (
      id bigserial PRIMARY KEY,
      user_id uuid REFERENCES users(id) ON DELETE SET NULL,
      model text NOT NULL,
      input_tokens int NOT NULL,
      output_tokens int NOT NULL,
      cost_usd numeric(12,6) NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    -- مخزن المزوّد التجريبي فقط (يحاكي سجلات بوابة الدفع). لا يُستخدم مع مزوّد حقيقي.
    CREATE TABLE mock_provider_invoices (
      id text PRIMARY KEY,
      amount_halalas int NOT NULL,
      status text NOT NULL CHECK (status IN ('initiated','paid','failed','refunded','partially_refunded')),
      refunded_halalas int NOT NULL DEFAULT 0,
      metadata jsonb NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP TABLE IF EXISTS mock_provider_invoices, ai_usage, improvements, rate_limits, audit_log, notifications,
      customer_requests, refunds, payment_events, payments, booking_events, bookings, announcements, closures,
      vacations, open_days, settings_versions, settings, sessions, users CASCADE;
  `.execute(db);
}
