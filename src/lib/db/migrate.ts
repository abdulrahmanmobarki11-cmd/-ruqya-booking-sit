import { Migrator, type Migration, type MigrationProvider } from "kysely/migration";
import { getDb } from "./index";
import * as m001 from "./migrations/001_initial";
import * as m002 from "./migrations/002_coordinator_only";
import * as m003 from "./migrations/003_manual_payment_patient";
import * as m004 from "./migrations/004_patients_visits";
import * as m005 from "./migrations/005_schedule_notices";
import * as m006 from "./migrations/006_bilingual";
import * as m007 from "./migrations/007_groups_receipts";
import * as m008 from "./migrations/008_receipt_review_mfa";

const migrations: Record<string, Migration> = { "001_initial": m001, "002_coordinator_only": m002, "003_manual_payment_patient": m003, "004_patients_visits": m004, "005_schedule_notices": m005, "006_bilingual": m006, "007_groups_receipts": m007, "008_receipt_review_mfa": m008 };

class StaticProvider implements MigrationProvider {
  async getMigrations() { return migrations; }
}

export async function migrateToLatest() {
  const migrator = new Migrator({ db: getDb(), provider: new StaticProvider() });
  const { error, results } = await migrator.migrateToLatest();
  for (const r of results ?? []) console.log(`${r.status === "Success" ? "✓" : "✗"} ${r.migrationName}`);
  if (error) throw error;
}
