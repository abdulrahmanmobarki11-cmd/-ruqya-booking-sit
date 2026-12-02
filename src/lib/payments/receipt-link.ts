import "server-only";
import { keyedHash, safeEqual } from "@/lib/crypto";

/**
 * روابط عرض الإيصال للمنسق: موقّعة وقصيرة الصلاحية (5 دقائق) ومربوطة بحساب المنسق،
 * وتتطلب جلسته وصلاحيته أيضًا. لا توجد روابط عامة دائمة للمرفقات.
 */
const TTL_SECONDS = 300;

export function signedReceiptPath(receiptId: string, userId: string, now = Date.now()) {
  const exp = Math.floor(now / 1000) + TTL_SECONDS;
  const sig = keyedHash("receipt-view", `${receiptId}.${userId}.${exp}`);
  return `/api/admin/receipts/${receiptId}?e=${exp}&s=${sig}`;
}

export function verifyReceiptSignature(receiptId: string, userId: string, exp: string | null, sig: string | null, now = Date.now()) {
  if (!exp || !sig || !/^\d{1,12}$/.test(exp) || !/^[0-9a-f]{64}$/.test(sig)) return false;
  if (Number(exp) * 1000 < now) return false;
  return safeEqual(sig, keyedHash("receipt-view", `${receiptId}.${userId}.${exp}`));
}
