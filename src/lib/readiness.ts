import "server-only";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { sql } from "kysely";
import { db } from "@/lib/db";
import { isProduction } from "@/lib/env";
import { bankConfigured, getSetting } from "@/lib/settings";
import { siteConfig } from "@/lib/site";
import { uploadsDir } from "@/lib/uploads";
import { isValidSaIban } from "@/lib/validation";

/**
 * جاهزية استقبال الحجوزات الحقيقية. إن نقص شيء أساسي يُعطَّل الحجز ويعمل الموقع كصفحة تعريفية
 * (بلا بيانات تجريبية ولا بيانات تحويل وهمية)، وتظهر القائمة للمنسق في لوحته.
 * يُفرض في الإنتاج (أو بـ ENFORCE_BOOKING_READINESS=true)؛ في التطوير يُعرض فقط.
 */
export interface ReadinessCheck { key: string; ok: boolean; label: string; fix: string }

let cache: { at: number; value: { ready: boolean; enforced: boolean; checks: ReadinessCheck[] } } | null = null;

export function readinessEnforced() {
  const v = process.env.ENFORCE_BOOKING_READINESS;
  return v ? v === "true" : isProduction;
}

export async function bookingReadiness(opts: { fresh?: boolean } = {}) {
  if (!opts.fresh && cache && Date.now() - cache.at < 30_000) return cache.value;
  const checks: ReadinessCheck[] = [];
  const add = (key: string, ok: boolean, label: string, fix: string) => checks.push({ key, ok, label, fix });

  let dbOk = false;
  try { await sql`select 1`.execute(db); dbOk = true; } catch { dbOk = false; }
  add("db", dbOk, "اتصال قاعدة بيانات الإنتاج", "اضبط DATABASE_URL وتأكد أن PostgreSQL يعمل (deploy/setup.sh يشغّله تلقائيًا).");

  let storageOk = false;
  try {
    const dir = path.join(uploadsDir(), "receipts");
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    const probe = path.join(dir, `.probe-${crypto.randomBytes(6).toString("hex")}`);
    await fs.writeFile(probe, "ok", { mode: 0o600 });
    await fs.rm(probe, { force: true });
    storageOk = Boolean(process.env.APP_ENCRYPTION_KEY);
  } catch { storageOk = false; }
  add("storage", storageOk, "تخزين خاص مشفّر للإيصالات", "اضبط UPLOADS_DIR على مجلد دائم خارج public، وAPP_ENCRYPTION_KEY (يولّده deploy/setup.sh).");

  let coordOk = false, bankOk = false, policiesOk = false, offsiteOk = false, restoreOk = false;
  if (dbOk) {
    try {
      const c = await db.selectFrom("users").select((eb) => eb.fn.countAll<string>().as("n"))
        .where("is_active", "=", true).where("totp_enabled", "=", true).executeTakeFirstOrThrow();
      coordOk = Number(c.n) > 0;
      const bank = await getSetting("bank");
      bankOk = bankConfigured(bank) && (!bank.iban || isValidSaIban(bank.iban));
      const published = await db.selectFrom("settings").select("key").where("key", "=", "content").executeTakeFirst();
      policiesOk = Boolean(published);
      const bk = await getSetting("backup_status");
      offsiteOk = Boolean(bk.lastOffsiteAt && Date.now() - Date.parse(bk.lastOffsiteAt) < 48 * 3600e3);
      restoreOk = Boolean(bk.lastRestoreTestAt);
    } catch { /* تبقى false */ }
  }
  add("coordinator", coordOk, "حساب منسق فعلي مفعّل بالتحقق الثنائي", "أنشئ الحساب بالأمر npm run user:create، ثم ادخل وفعّل التحقق الثنائي.");
  add("bank", bankOk, "بيانات التحويل البنكي الصحيحة", "أدخلها من «إعدادات الجدول والسعر ← الحساب البنكي» (الاسم، والآيبان أو رقم الحساب).");
  const pub = siteConfig().pub;
  const urlOk = pub.startsWith("https://") && !/\/\/(localhost|127\.|0\.0\.0\.0|[^/]*\.localhost)/.test(pub);
  add("url", urlOk || !readinessEnforced(), "رابط عام ثابت (https)", "اضبط PUBLIC_SITE_URL على رابط العميل العام الدائم.");
  add("offsite", offsiteOk, "نسخة احتياطية مشفّرة خارج الخادم (آخر 48 ساعة)",
    "اضبط OFFSITE_REMOTE وBACKUP_PASSPHRASE في .env وأعدّ rclone، ثم شغّل: sudo bash deploy/backup-offsite.sh (يتكرر يوميًا تلقائيًا).");
  add("restore", restoreOk, "اختبار استعادة ناجح من النسخة الخارجية",
    "شغّل: sudo bash deploy/restore.sh --test (يستعيد آخر نسخة خارجية في قاعدة مؤقتة ويقارنها دون المساس بالبيانات الحية).");
  add("policies", policiesOk, "مراجعة سياسة الحجز والخصوصية ونشرهما", "راجع «محتوى الموقع» ثم اضغط «نشر» مرة واحدة على الأقل.");

  const enforced = readinessEnforced();
  const value = { ready: checks.every((c) => c.ok), enforced, checks };
  cache = { at: Date.now(), value };
  return value;
}

/** هل يُسمح باستقبال الحجوزات الآن؟ */
export async function bookingOpen() {
  const r = await bookingReadiness();
  return r.ready || !r.enforced;
}

export function resetReadinessCache() { cache = null; }
