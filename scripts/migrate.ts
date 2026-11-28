import "./load-env";
import { migrateToLatest } from "../src/lib/db/migrate";
import { closeDb } from "../src/lib/db";

migrateToLatest()
  .then(() => console.log("تم تحديث قاعدة البيانات"))
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(closeDb);
