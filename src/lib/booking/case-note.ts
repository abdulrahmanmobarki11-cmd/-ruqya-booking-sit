import "server-only";
import { db } from "@/lib/db";
import { decrypt, encrypt } from "@/lib/crypto";

/**
 * ملاحظة الحالة لكل زيارة: يكتبها المنسق لمعرفة الحالة ومتابعتها.
 * بيانات صحية حساسة: تُخزَّن مشفّرة، ولا تظهر إلا في لوحة المنسق، ولا تُرسل للعميل
 * ولا للمساعد الذكي ولا تُضمَّن في التصدير.
 */
export const CASE_NOTE_MAX = 2000;

export async function setCaseNote(bookingId: string, text: string, userId: string) {
  const t = text.trim().slice(0, CASE_NOTE_MAX);
  await db.updateTable("bookings").set({
    case_note_enc: t ? encrypt(t) : null, case_note_at: t ? new Date() : null, case_note_by: t ? userId : null, updated_at: new Date(),
  }).where("id", "=", bookingId).execute();
}

export function readCaseNote(enc: string | null): string {
  if (!enc) return "";
  try { return decrypt(enc); } catch { return "تعذّر فك تشفير الملاحظة"; }
}
