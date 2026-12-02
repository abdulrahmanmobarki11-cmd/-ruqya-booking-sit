import "./load-env";
import crypto from "node:crypto";
import { db, closeDb } from "../src/lib/db";
import { hashPassword, passwordProblems } from "../src/lib/auth/password";

/**
 * إنشاء حساب منسق (الدور الوحيد، بصلاحيات كاملة):
 *   npm run user:create -- --email coord@example.com --name "اسم المنسق"
 * كلمة المرور: تُقرأ من المتغير INITIAL_PASSWORD إن وُجد، وإلا تُولَّد كلمة قوية وتُطبع مرة واحدة فقط.
 */
function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const email = arg("email")?.trim().toLowerCase();
  const name = arg("name")?.trim();
  if (!email || !name) {
    console.error('الاستخدام: npm run user:create -- --email x@y.com --name "الاسم"');
    process.exit(1);
  }
  const generated = !process.env.INITIAL_PASSWORD;
  const password = process.env.INITIAL_PASSWORD || crypto.randomBytes(12).toString("base64url") + "7a";
  const problem = passwordProblems(password);
  if (problem) { console.error(problem); process.exit(1); }
  const existing = await db.selectFrom("users").select("id").where("email", "=", email).executeTakeFirst();
  if (existing) { console.error("يوجد مستخدم بهذا البريد"); process.exit(1); }
  await db.insertInto("users").values({ email, name, role: "coordinator", password_hash: await hashPassword(password) }).execute();
  console.log(`تم إنشاء حساب المنسق ${email}.`);
  if (generated) console.log(`كلمة المرور المؤقتة (تُعرض مرة واحدة): ${password}\nغيّرها بعد الدخول من صفحة «الأمان والتكاملات» وفعّل التحقق الثنائي.`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(closeDb);
