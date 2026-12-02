import "./load-env";
import { closeDb } from "../src/lib/db";
import { getSetting, saveSetting } from "../src/lib/settings";
import { audit } from "../src/lib/audit";

/**
 * تسجيل نتيجة النسخ الاحتياطي خارج الخادم أو اختبار الاستعادة (تستدعيه سكربتات deploy/ فقط):
 *   npm run -s backup:record -- offsite "<اسم الملف>"
 *   npm run -s backup:record -- restore-test "<ملخص النتيجة>"
 * تظهر النتيجة في «جاهزية الحجز» بلوحة المنسق.
 */
async function main() {
  const [kind, detail = ""] = process.argv.slice(2);
  const now = new Date().toISOString();
  const cur = await getSetting("backup_status");
  if (kind === "offsite") {
    await saveSetting("backup_status", { ...cur, lastOffsiteAt: now, lastOffsiteFile: detail.slice(0, 200) }, null, "نسخة خارج الخادم");
    await audit(null, "backup.offsite", detail.slice(0, 200));
  } else if (kind === "restore-test") {
    await saveSetting("backup_status", { ...cur, lastRestoreTestAt: now, lastRestoreTestDetail: detail.slice(0, 500) }, null, "اختبار استعادة ناجح");
    await audit(null, "backup.restore_test", null, { detail: detail.slice(0, 500) });
  } else {
    throw new Error("الاستخدام: backup:record -- offsite|restore-test \"<تفاصيل>\"");
  }
  console.log(`سُجّل: ${kind} ${now}`);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; }).finally(closeDb);
