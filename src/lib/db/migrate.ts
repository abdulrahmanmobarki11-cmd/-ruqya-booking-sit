import { Migrator, type Migration, type MigrationProvider } from "kysely/migration";
import { getDb } from "./index";
import * as m001 from "./migrations/001_initial";

const migrations: Record<string, Migration> = { "001_initial": m001 };

class StaticProvider implements MigrationProvider {
  async getMigrations() { return migrations; }
}

export async function migrateToLatest() {
  const migrator = new Migrator({ db: getDb(), provider: new StaticProvider() });
  const { error, results } = await migrator.migrateToLatest();
  for (const r of results ?? []) console.log(`${r.status === "Success" ? "✓" : "✗"} ${r.migrationName}`);
  if (error) throw error;
}
