import "server-only";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { decryptBuffer, encryptBuffer, sha256Buffer } from "@/lib/crypto";
import { logBookingEvent } from "@/lib/booking/events";
import { getSetting } from "@/lib/settings";
import { uploadsDir } from "@/lib/uploads";
import { analyzeReceipt, ReceiptFileError, type ReceiptAnalysis, type ReceiptCheck } from "./receipt-check";

export { ReceiptFileError };
const MAX_PER_REQUEST = 5;

/** الحجز الرئيسي للطلب (أول مريض) — تُربط به الإيصالات. */
export async function leadBookingOf(bookingId: string) {
  const b = await db.selectFrom("bookings").select(["id", "group_id", "created_at"]).where("id", "=", bookingId).executeTakeFirst();
  if (!b) return null;
  if (!b.group_id) return { leadId: b.id, groupId: null, memberIds: [b.id], createdAt: b.created_at };
  const members = await db.selectFrom("bookings").select(["id", "created_at"]).where("group_id", "=", b.group_id).orderBy("slot_start").execute();
  return { leadId: members[0].id, groupId: b.group_id, memberIds: members.map((m) => m.id), createdAt: members[0].created_at };
}

/**
 * يحفظ إيصال تحويل (PDF) مشفّرًا ويفحصه فحصًا مبدئيًا.
 * لا يؤكد الحجز أبدًا: التأكيد بزر «تم الدفع» من المنسق بعد مطابقة كشف الحساب.
 */
export async function submitReceipt(opts: { bookingId: string; file: Buffer; by: "customer" | "coordinator"; userId?: string | null; now?: Date }) {
  const now = opts.now ?? new Date();
  const lead = await leadBookingOf(opts.bookingId);
  if (!lead) throw new ReceiptFileError("الحجز غير موجود");
  const members = await db.selectFrom("bookings").select(["id", "status", "price_halalas", "payment_due_at"]).where("id", "in", lead.memberIds).execute();
  const pending = members.filter((m) => m.status === "pending_payment");
  if (!pending.length) throw new ReceiptFileError("هذا الطلب ليس بانتظار الدفع");

  const sha = sha256Buffer(opts.file);
  const previous = await db.selectFrom("payment_receipts").select(["id", "booking_id", "extracted"]).where("booking_id", "=", lead.leadId).execute();
  if (previous.length >= MAX_PER_REQUEST) throw new ReceiptFileError("تجاوزت عدد الإيصالات المسموح به لهذا الطلب. تواصل مع المنسق عبر واتساب.");
  const same = await db.selectFrom("payment_receipts").innerJoin("bookings", "bookings.id", "payment_receipts.booking_id")
    .select(["payment_receipts.id", "payment_receipts.booking_id", "bookings.reference"]).where("file_sha256", "=", sha).execute();
  const sameHere = same.find((r) => r.booking_id === lead.leadId);
  if (sameHere) return { id: sameHere.id, duplicateUpload: true as const, analysis: null };

  const [bank] = await Promise.all([getSetting("bank")]);
  const amount = pending.reduce((a, m) => a + m.price_halalas, 0);
  const deadline = pending.map((m) => m.payment_due_at).filter(Boolean).sort((a, b) => a!.getTime() - b!.getTime())[0] ?? null;
  const analysis: ReceiptAnalysis = await analyzeReceipt(opts.file, {
    iban: bank.iban, accountNumber: bank.accountNumber, accountName: bank.accountName,
    amountHalalas: amount, notBefore: lead.createdAt, deadline, now,
  });

  // الإيصال نفسه (أو رقم مرجع منه) مستخدم لطلب آخر
  const extra: ReceiptCheck[] = [];
  const elsewhere = same.filter((r) => r.booking_id !== lead.leadId);
  if (elsewhere.length) extra.push({ key: "duplicate", status: "fail", note: `الملف نفسه مرفوع سابقًا لحجز آخر (${elsewhere.map((r) => r.reference).join("، ")}).` });
  else if (analysis.extracted.refs.length) {
    const others = await db.selectFrom("payment_receipts").innerJoin("bookings", "bookings.id", "payment_receipts.booking_id")
      .select(["bookings.reference", "payment_receipts.extracted"]).where("payment_receipts.booking_id", "!=", lead.leadId)
      .where("payment_receipts.created_at", ">", new Date(now.getTime() - 365 * 86400_000)).execute();
    const hits = others.filter((o) => ((o.extracted as { refs?: string[] }).refs ?? []).some((r) => analysis.extracted.refs.includes(r)));
    if (hits.length) extra.push({ key: "duplicate", status: "warn", note: `رقم مرجعي في الإيصال ظهر في إيصال حجز آخر (${hits.map((h) => h.reference).join("، ")}). قد يكون رقم حساب المحوّل نفسه، أو إيصالًا مكررًا — تحقق.` });
  }
  const checks = [...analysis.checks, ...extra];
  const verdict = analysis.verdict === "unreadable" ? (extra.some((c) => c.status === "fail") ? "fail" : "unreadable")
    : checks.some((c) => c.status === "fail") ? "fail" : checks.some((c) => c.status === "warn") ? "review" : "pass";

  const dir = path.join(uploadsDir(), "receipts");
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, `${crypto.randomBytes(16).toString("hex")}.bin`);
  await fs.writeFile(file, encryptBuffer(opts.file), { mode: 0o600 });

  const row = await db.insertInto("payment_receipts").values({
    booking_id: lead.leadId, file_path: file, file_sha256: sha, size_bytes: opts.file.length,
    uploaded_by: opts.by, uploaded_by_user: opts.userId ?? null, verdict,
    checks: JSON.stringify(checks), extracted: JSON.stringify(analysis.extracted),
  }).returning("id").executeTakeFirstOrThrow();
  await logBookingEvent(db, {
    bookingId: lead.leadId, type: "receipt_uploaded", actor: opts.by === "customer" ? { type: "customer" } : { type: "user", id: opts.userId ?? undefined },
    note: `رُفع إيصال تحويل — الفحص المبدئي: ${verdict}`, data: { receiptId: row.id, verdict },
  });
  return { id: row.id, duplicateUpload: false as const, analysis: { ...analysis, checks, verdict } };
}

export async function receiptsFor(bookingId: string) {
  const lead = await leadBookingOf(bookingId);
  if (!lead) return [];
  return db.selectFrom("payment_receipts").select(["id", "verdict", "checks", "extracted", "uploaded_by", "created_at", "size_bytes"])
    .where("booking_id", "=", lead.leadId).orderBy("created_at", "desc").execute();
}

/** يقرأ الإيصال ويفك تشفيره (للمنسق فقط). */
export async function readReceiptFile(id: string) {
  const r = await db.selectFrom("payment_receipts").select(["file_path"]).where("id", "=", id).executeTakeFirst();
  if (!r) return null;
  const resolved = path.resolve(r.file_path);
  if (!resolved.startsWith(uploadsDir() + path.sep)) return null;
  const blob = await fs.readFile(resolved).catch(() => null);
  return blob ? decryptBuffer(blob) : null;
}
