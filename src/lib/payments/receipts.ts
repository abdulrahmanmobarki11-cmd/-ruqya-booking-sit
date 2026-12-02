import "server-only";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { decryptBuffer, encryptBuffer, keyedHash, sha256Buffer } from "@/lib/crypto";
import { logBookingEvent } from "@/lib/booking/events";
import { getSetting } from "@/lib/settings";
import { riyadhDay } from "@/lib/time";
import { uploadsDir } from "@/lib/uploads";
import { analyzeReceipt, ReceiptFileError, type ReceiptAnalysis, type ReceiptCheck } from "./receipt-check";
import { detectReceiptFile, ReceiptTypeError } from "./receipt-file";

export { ReceiptFileError, ReceiptTypeError };
const MAX_PER_REQUEST = 8;

/** أخطاء بيانات نموذج الإيصال (بأكواد تعرضها الواجهة بلغة العميل). */
export class ReceiptInputError extends Error {
  constructor(public code: "payer" | "date" | "ack" | "closed" | "many" | "notfound", message: string) { super(message); }
}

/** الحجز الرئيسي للطلب (أول مريض) — تُربط به الإيصالات. */
export async function leadBookingOf(bookingId: string) {
  const b = await db.selectFrom("bookings").select(["id", "group_id", "created_at"]).where("id", "=", bookingId).executeTakeFirst();
  if (!b) return null;
  if (!b.group_id) return { leadId: b.id, groupId: null, memberIds: [b.id], createdAt: b.created_at };
  const members = await db.selectFrom("bookings").select(["id", "created_at"]).where("group_id", "=", b.group_id).orderBy("slot_start").execute();
  return { leadId: members[0].id, groupId: b.group_id, memberIds: members.map((m) => m.id), createdAt: members[0].created_at };
}

/** العميل أعلن أنه حوّل المبلغ ← «بانتظار رفع الإيصال» (من «بانتظار التحويل» فقط). */
export async function markTransferred(bookingId: string) {
  const lead = await leadBookingOf(bookingId);
  if (!lead) throw new ReceiptInputError("notfound", "الحجز غير موجود");
  await db.updateTable("bookings").set({ payment_stage: "awaiting_receipt", updated_at: new Date() })
    .where("id", "in", lead.memberIds).where("status", "=", "pending_payment")
    .where((eb) => eb.or([eb("payment_stage", "is", null), eb("payment_stage", "=", "awaiting_transfer")])).execute();
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface SubmitReceiptInput {
  bookingId: string; file: Buffer; filename: string; declaredMime: string;
  by: "customer" | "coordinator"; userId?: string | null;
  /** اسم المحوّل كما يظهر في الإيصال، وتاريخ الحوالة، وإقرار العميل بوضوحهما */
  payerName: string; transferDate: string; acknowledged: boolean;
  now?: Date;
}

/**
 * يحفظ إيصال التحويل مشفّرًا في تخزين خاص (خارج public) ويغيّر المرحلة إلى «الإيصال مرفوع — بانتظار مراجعة المنسق».
 * لا يؤكد الحجز أبدًا. إيصال PDF يُفحص آليًا فحصًا مبدئيًا؛ الصور تُراجع بصريًا.
 * لا يُسجَّل محتوى الإيصال في السجلات.
 */
export async function submitReceipt(opts: SubmitReceiptInput) {
  const now = opts.now ?? new Date();
  const lead = await leadBookingOf(opts.bookingId);
  if (!lead) throw new ReceiptInputError("notfound", "الحجز غير موجود");
  const members = await db.selectFrom("bookings").select(["id", "status", "price_halalas", "payment_due_at"]).where("id", "in", lead.memberIds).execute();
  const pending = members.filter((m) => m.status === "pending_payment");
  if (!pending.length) throw new ReceiptInputError("closed", "هذا الطلب ليس بانتظار الدفع");

  const payerName = opts.payerName.trim().replace(/\s+/g, " ");
  if (payerName.length < 3 || payerName.length > 100) throw new ReceiptInputError("payer", "اكتب اسم المحوّل كما يظهر في الإيصال");
  // تاريخ الحوالة: ليس في المستقبل، ولا قبل الحجز بأكثر من يومين (فرق التوقيت والتحويل المبكر)
  const today = riyadhDay(now), earliest = riyadhDay(new Date(lead.createdAt.getTime() - 2 * 864e5));
  const td = opts.transferDate.trim();
  if (!DATE_RE.test(td) || Number.isNaN(Date.parse(td + "T00:00:00Z")) || td > today || td < earliest) {
    throw new ReceiptInputError("date", "تاريخ الحوالة غير صحيح");
  }
  if (opts.by === "customer" && !opts.acknowledged) throw new ReceiptInputError("ack", "يلزم الإقرار بأن اسم المحوّل وتاريخ الحوالة ظاهران بوضوح");

  const booking = await getSetting("booking");
  const { mime } = detectReceiptFile(opts.file, opts.filename, opts.declaredMime, booking.receiptMaxMb * 1048576);

  const sha = sha256Buffer(opts.file);
  const previous = await db.selectFrom("payment_receipts").select(["id", "file_sha256"]).where("booking_id", "=", lead.leadId).execute();
  if (previous.some((r) => r.file_sha256 === sha)) {
    const same = previous.find((r) => r.file_sha256 === sha)!;
    return { id: same.id, duplicateUpload: true as const, analysis: null };
  }
  if (previous.length >= MAX_PER_REQUEST) throw new ReceiptInputError("many", "تجاوزت عدد الإيصالات المسموح به لهذا الطلب. تواصل مع المنسق عبر واتساب.");

  const amount = pending.reduce((a, m) => a + m.price_halalas, 0);
  let analysis: ReceiptAnalysis;
  if (mime === "application/pdf") {
    const bank = await getSetting("bank");
    const deadline = pending.map((m) => m.payment_due_at).filter(Boolean).sort((a, b) => a!.getTime() - b!.getTime())[0] ?? null;
    analysis = await analyzeReceipt(opts.file, {
      iban: bank.iban, accountNumber: bank.accountNumber, accountName: bank.accountName,
      amountHalalas: amount, notBefore: lead.createdAt, deadline, now,
    });
  } else {
    analysis = {
      verdict: "review", extracted: { amounts: [], dates: [], ibans: [], refs: [], producer: null, creator: null, pages: 1, textLength: 0 },
      checks: [{ key: "file", status: "info", note: "صورة إيصال: راجع بصريًا اسم المحوّل وتاريخ الحوالة والمبلغ والحساب المستفيد." }],
    };
  }

  // تكرار: الملف نفسه أو رقم مرجعي منه لطلب آخر (يُقارن ببصمات، ولا تُخزَّن الأرقام نفسها)
  const refHashes = analysis.extracted.refs.map((r) => keyedHash("receipt-ref", r));
  const extra: ReceiptCheck[] = [];
  const elsewhere = await db.selectFrom("payment_receipts").innerJoin("bookings", "bookings.id", "payment_receipts.booking_id")
    .select(["bookings.reference"]).where("file_sha256", "=", sha).where("payment_receipts.booking_id", "!=", lead.leadId).execute();
  if (elsewhere.length) extra.push({ key: "duplicate", status: "fail", note: `الملف نفسه مرفوع سابقًا لحجز آخر (${elsewhere.map((r) => r.reference).join("، ")}).` });
  else if (refHashes.length) {
    const others = await db.selectFrom("payment_receipts").innerJoin("bookings", "bookings.id", "payment_receipts.booking_id")
      .select(["bookings.reference", "payment_receipts.extracted"]).where("payment_receipts.booking_id", "!=", lead.leadId)
      .where("payment_receipts.created_at", ">", new Date(now.getTime() - 365 * 86400_000)).execute();
    const hits = others.filter((o) => ((o.extracted as { refHashes?: string[] }).refHashes ?? []).some((h) => refHashes.includes(h)));
    if (hits.length) extra.push({ key: "duplicate", status: "warn", note: `رقم مرجعي في الإيصال ظهر في إيصال حجز آخر (${hits.map((h) => h.reference).join("، ")}). قد يكون رقم حساب المحوّل نفسه، أو إيصالًا مكررًا — تحقق.` });
  }
  const checks = [...analysis.checks, ...extra];
  const verdict = mime !== "application/pdf" ? (extra.some((c) => c.status === "fail") ? "fail" : "manual")
    : analysis.verdict === "unreadable" ? (extra.some((c) => c.status === "fail") ? "fail" : "unreadable")
    : checks.some((c) => c.status === "fail") ? "fail" : checks.some((c) => c.status === "warn") ? "review" : "pass";

  const dir = path.join(uploadsDir(), "receipts");
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, `${crypto.randomBytes(16).toString("hex")}.bin`);
  await fs.writeFile(file, encryptBuffer(opts.file), { mode: 0o600 });

  const row = await db.transaction().execute(async (trx) => {
    // الإيصالات السابقة غير المراجَعة تُستبدل (تبقى في السجل)
    await trx.updateTable("payment_receipts").set({ review_status: "superseded" })
      .where("booking_id", "=", lead.leadId).where("review_status", "=", "pending").execute();
    const r = await trx.insertInto("payment_receipts").values({
      booking_id: lead.leadId, file_path: file, file_sha256: sha, size_bytes: opts.file.length, mime,
      uploaded_by: opts.by, uploaded_by_user: opts.userId ?? null, verdict,
      payer_name: payerName, transfer_date: td, acknowledged: opts.acknowledged,
      checks: JSON.stringify(checks),
      // لا نخزّن أرقامًا أو نصوصًا من الإيصال: بصمات المراجع ومعلومات وصفية فقط
      extracted: JSON.stringify({ refHashes, pages: analysis.extracted.pages, textLength: analysis.extracted.textLength, producer: analysis.extracted.producer }),
    }).returning("id").executeTakeFirstOrThrow();
    await trx.updateTable("bookings").set({ payment_stage: "receipt_submitted", updated_at: new Date() })
      .where("id", "in", lead.memberIds).where("status", "=", "pending_payment").execute();
    await logBookingEvent(trx, {
      bookingId: lead.leadId, type: "receipt_uploaded",
      actor: opts.by === "customer" ? { type: "customer" } : { type: "user", id: opts.userId ?? undefined },
      note: "رُفع إيصال تحويل — بانتظار مراجعة المنسق", data: { receiptId: r.id, verdict, mime },
    });
    return r;
  });
  return { id: row.id, duplicateUpload: false as const, analysis: { ...analysis, checks, verdict } };
}

export async function receiptsFor(bookingId: string) {
  const lead = await leadBookingOf(bookingId);
  if (!lead) return [];
  return db.selectFrom("payment_receipts").leftJoin("users", "users.id", "payment_receipts.reviewed_by")
    .select(["payment_receipts.id", "verdict", "checks", "uploaded_by", "payment_receipts.created_at", "size_bytes", "mime", "payer_name", "transfer_date",
      "acknowledged", "review_status", "review_reason", "reviewed_at", "users.name as reviewer_name"])
    .where("payment_receipts.booking_id", "=", lead.leadId).orderBy("payment_receipts.created_at", "desc").execute();
}

/** يقرأ الإيصال ويفك تشفيره (للمنسق فقط، بعد التحقق من الجلسة والتوقيع). */
export async function readReceiptFile(id: string) {
  const r = await db.selectFrom("payment_receipts").select(["file_path", "mime"]).where("id", "=", id).executeTakeFirst();
  if (!r) return null;
  const resolved = path.resolve(r.file_path);
  if (!resolved.startsWith(uploadsDir() + path.sep)) return null;
  const blob = await fs.readFile(resolved).catch(() => null);
  return blob ? { data: decryptBuffer(blob), mime: r.mime } : null;
}
