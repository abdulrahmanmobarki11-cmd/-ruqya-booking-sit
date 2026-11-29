import type { ColumnType, Generated, Selectable } from "kysely";

type Ts = ColumnType<Date, Date | string | undefined, Date | string>;
type TsNullable = ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
/** أعمدة date تُعاد كنص YYYY-MM-DD (ضبطنا محوّل pg لذلك). */
type DateStr = ColumnType<string, string, string>;
type Json<T = unknown> = ColumnType<T, string, string>;

/** دور واحد فقط: المنسق (بصلاحيات كاملة). */
export type Role = "coordinator";
export type BookingStatus =
  | "pending_payment" | "confirmed" | "reschedule_requested" | "refund_requested" | "cancelled" | "no_show" | "completed";
export type PaymentStatus = "pending" | "paid" | "failed" | "refunded" | "partially_refunded" | "refund_pending";

export interface UsersTable {
  id: Generated<string>;
  email: string;
  name: string;
  password_hash: string;
  role: ColumnType<Role, Role | undefined, Role>;
  extra_permissions: ColumnType<string[], string[] | undefined, string[]>;
  totp_secret_enc: string | null;
  totp_enabled: Generated<boolean>;
  is_active: Generated<boolean>;
  failed_logins: Generated<number>;
  locked_until: TsNullable;
  last_login_at: TsNullable;
  /** رموز استعادة التحقق الثنائي — بصمات sha256 فقط، تُحذف عند استخدامها */
  recovery_codes: ColumnType<string[], string | undefined, string>;
  created_at: Generated<Date>;
}
export interface SessionsTable {
  id: string;
  user_id: string;
  mfa_verified: Generated<boolean>;
  created_at: Generated<Date>;
  expires_at: Ts;
  ip: string | null;
  user_agent: string | null;
}
export interface SettingsTable { key: string; value: Json; updated_at: Generated<Date>; updated_by: string | null }
export interface SettingsVersionsTable {
  id: Generated<string>; key: string; value: Json; note: string | null; changed_by: string | null; changed_at: Generated<Date>;
}
export interface OpenDaysTable { day: DateStr; note: string | null; opened_by: string | null; opened_at: Generated<Date> }
export interface VacationsTable {
  id: Generated<string>; start_date: DateStr; end_date: DateStr; title: string; created_by: string | null; created_at: Generated<Date>;
}
export interface ClosuresTable {
  id: Generated<string>; kind: "period" | "slot"; day: DateStr; period_key: string | null; slot_start: TsNullable;
  reason: string; created_by: string | null; created_at: Generated<Date>;
}
export interface AnnouncementsTable {
  id: Generated<string>; title: string; body: string; vacation_id: string | null; is_visible: Generated<boolean>;
  show_from: TsNullable; show_until: TsNullable; hide_mode: "manual" | "vacation_end" | "return_day";
  title_en: string | null; body_en: string | null;
  created_by: string | null; updated_at: Generated<Date>;
}
export interface BookingsTable {
  id: Generated<string>;
  reference: string;
  access_token_hash: string;
  customer_name: string;
  customer_phone: string;
  day: DateStr;
  slot_start: Ts;
  slot_end: Ts;
  period_key: string;
  price_halalas: number;
  currency: Generated<string>;
  status: BookingStatus;
  payment_status: PaymentStatus;
  hold_expires_at: TsNullable;
  cancel_reason: string | null;
  terms_version: string;
  consent_at: Ts;
  needs_review: Generated<boolean>;
  review_note: string | null;
  reminder_sent_at: TsNullable;
  anonymized_at: TsNullable;
  is_demo: Generated<boolean>;
  patient_age: number | null;
  /** رقم الهوية/الإقامة مشفّرًا (AES-256-GCM) */
  national_id_enc: string | null;
  /** بصمة HMAC لرقم الهوية للبحث دون فك التشفير */
  national_id_hash: string | null;
  /** مهلة السداد في وضع التحويل البنكي */
  payment_due_at: TsNullable;
  patient_id: string | null;
  /** لغة العميل عند الحجز — تُرسل رسائله بها */
  lang: Generated<"ar" | "en">;
  discount_halalas: Generated<number>;
  visit_stage: "car" | "hall" | "sheikh" | "done" | null;
  arrived_at: TsNullable;
  hall_at: TsNullable;
  sheikh_at: TsNullable;
  done_at: TsNullable;
  cancelled_at: TsNullable;
  /** مرحلة الدفع بالتحويل أثناء «بانتظار الدفع» */
  payment_stage: PaymentStage | null;
  /** طلب الحجز (عدة مرضى بتحويل واحد)؛ فارغ للحجوزات القديمة */
  group_id: string | null;
  /** ملاحظة الحالة لهذه الزيارة — مشفّرة، للمنسق فقط */
  case_note_enc: string | null;
  case_note_at: TsNullable;
  case_note_by: string | null;
  created_at: Generated<Date>;
  confirmed_at: TsNullable;
  updated_at: Generated<Date>;
}
export interface BookingGroupsTable {
  id: Generated<string>;
  lead_reference: string;
  contact_phone: string;
  lang: "ar" | "en";
  patient_count: number;
  total_halalas: number;
  payment_due_at: TsNullable;
  access_token_enc: string | null;
  created_at: Generated<Date>;
}
export type ReceiptVerdict = "pass" | "review" | "fail" | "unreadable" | "manual";
export type PaymentStage = "awaiting_transfer" | "awaiting_receipt" | "receipt_submitted" | "receipt_rejected";
export type ReceiptReview = "pending" | "accepted" | "rejected" | "superseded";
export interface PaymentReceiptsTable {
  id: Generated<string>;
  booking_id: string;
  file_path: string;
  file_sha256: string;
  size_bytes: number;
  uploaded_by: "customer" | "coordinator";
  uploaded_by_user: string | null;
  verdict: ReceiptVerdict;
  checks: ColumnType<unknown, string, string>;
  extracted: ColumnType<unknown, string, string>;
  payer_name: string | null;
  transfer_date: ColumnType<string | null, string | null | undefined, string | null>;
  mime: Generated<string>;
  acknowledged: Generated<boolean>;
  review_status: Generated<ReceiptReview>;
  review_reason: string | null;
  reviewed_by: string | null;
  reviewed_at: TsNullable;
  created_at: Generated<Date>;
}
export interface PatientsTable {
  id: Generated<string>;
  national_id_hash: string;
  national_id_enc: string;
  name: string;
  phone: string;
  age: number | null;
  preferred_period: string | null;
  discount_halalas: Generated<number>;
  min_gap_days: number | null;
  allow_once: Generated<boolean>;
  notes: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  updated_by: string | null;
}
export interface ScheduleNoticesTable {
  id: Generated<string>;
  week_start: ColumnType<string, string, string>;
  has_changes: boolean;
  summary: string;
  details: ColumnType<unknown, string, string>;
  read_at: TsNullable;
  read_by: string | null;
  created_at: Generated<Date>;
}
export interface BookingEventsTable {
  id: Generated<string>; booking_id: string; type: string; from_status: string | null; to_status: string | null;
  actor_type: "system" | "customer" | "user" | "provider"; actor_id: string | null; actor_name: string | null;
  note: string | null; data: Json | null; created_at: Generated<Date>;
}
export interface PaymentsTable {
  id: Generated<string>; booking_id: string; provider: string; provider_ref: string; provider_payment_id: string | null;
  amount_halalas: number; refunded_halalas: Generated<number>; currency: Generated<string>; status: PaymentStatus;
  method: string | null; provider_status: string | null; checkout_url: string | null;
  created_at: Generated<Date>; updated_at: Generated<Date>;
}
export interface PaymentEventsTable {
  id: Generated<string>; provider: string; event_id: string | null; event_type: string | null; provider_ref: string | null;
  authentic: boolean; outcome: string | null; received_at: Generated<Date>;
}
export interface RefundsTable {
  id: Generated<string>; payment_id: string; amount_halalas: number; status: "pending" | "succeeded" | "failed";
  provider_refund_id: string | null; note: string | null; executed_by: string | null; error: string | null; created_at: Generated<Date>;
}
export interface CustomerRequestsTable {
  id: Generated<string>; booking_id: string; type: "reschedule" | "refund"; channel: Generated<string>; received_at: Ts;
  timing: "on_time" | "late" | "after_appointment"; confirmation_seen: Generated<boolean>;
  attachment_path: string | null; attachment_mime: string | null; attachment_expires_at: TsNullable;
  status: Generated<"pending" | "approved" | "rejected">; customer_note: string | null; decision_note: string | null;
  decided_by: string | null; decided_by_name: string | null; decided_at: TsNullable; exception_granted: Generated<boolean>;
  created_by: string | null; created_at: Generated<Date>;
}
export interface NotificationsTable {
  id: Generated<string>; booking_id: string | null; kind: "confirmation" | "reminder" | "manual" | "cancellation" | "payment_request" | "schedule_update"; channel: Generated<string>;
  status: "sent" | "failed" | "pending_setup"; body: string; provider_message_id: string | null; error: string | null;
  created_at: Generated<Date>;
}
export interface AuditLogTable {
  id: Generated<string>; user_id: string | null; user_name: string | null; action: string; target: string | null;
  details: Json | null; ip: string | null; created_at: Generated<Date>;
}
export interface RateLimitsTable { key: string; window_start: Ts; count: number }
export interface ImprovementsTable {
  id: Generated<string>; title: string; problem: string; evidence: string; proposal: string; expected_impact: string; risks: string;
  source: "user" | "rules" | "ai"; status: Generated<"new" | "in_review" | "accepted" | "rejected" | "implemented">;
  created_by: string | null; decided_by: string | null; decided_by_name: string | null; decided_at: TsNullable;
  decision_note: string | null; created_at: Generated<Date>;
}
export interface AiUsageTable {
  id: Generated<string>; user_id: string | null; model: string; input_tokens: number; output_tokens: number;
  cost_usd: ColumnType<string, number | string, number | string>; created_at: Generated<Date>;
}
export interface MockProviderInvoicesTable {
  id: string; amount_halalas: number; status: "initiated" | "paid" | "failed" | "refunded" | "partially_refunded";
  refunded_halalas: Generated<number>; metadata: Json; created_at: Generated<Date>;
}

export interface DB {
  users: UsersTable;
  sessions: SessionsTable;
  settings: SettingsTable;
  settings_versions: SettingsVersionsTable;
  open_days: OpenDaysTable;
  booking_groups: BookingGroupsTable;
  payment_receipts: PaymentReceiptsTable;
  vacations: VacationsTable;
  closures: ClosuresTable;
  announcements: AnnouncementsTable;
  bookings: BookingsTable;
  patients: PatientsTable;
  schedule_notices: ScheduleNoticesTable;
  booking_events: BookingEventsTable;
  payments: PaymentsTable;
  payment_events: PaymentEventsTable;
  refunds: RefundsTable;
  customer_requests: CustomerRequestsTable;
  notifications: NotificationsTable;
  audit_log: AuditLogTable;
  rate_limits: RateLimitsTable;
  improvements: ImprovementsTable;
  ai_usage: AiUsageTable;
  mock_provider_invoices: MockProviderInvoicesTable;
}

export type Booking = Selectable<BookingsTable>;
export type User = Selectable<UsersTable>;
export type Payment = Selectable<PaymentsTable>;
export type Patient = Selectable<PatientsTable>;
