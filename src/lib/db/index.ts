import { Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import type { DB } from "./schema";

// أعمدة date تبقى نصًا YYYY-MM-DD لتجنّب أخطاء المناطق الزمنية.
pg.types.setTypeParser(1082, (v: string) => v);
// bigint (bigserial) كنص.
pg.types.setTypeParser(20, (v: string) => v);

const globalForDb = globalThis as unknown as { __db?: Kysely<DB>; __pool?: pg.Pool };

export function getPool(): pg.Pool {
  if (!globalForDb.__pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL غير مضبوط");
    globalForDb.__pool = new pg.Pool({ connectionString: url, max: Number(process.env.DB_POOL_MAX ?? 10) });
  }
  return globalForDb.__pool;
}

export function getDb(): Kysely<DB> {
  if (!globalForDb.__db) {
    globalForDb.__db = new Kysely<DB>({ dialect: new PostgresDialect({ pool: getPool() }) });
  }
  return globalForDb.__db;
}

export const db = new Proxy({} as Kysely<DB>, {
  get(_t, prop) {
    const real = getDb() as unknown as Record<string | symbol, unknown>;
    const v = real[prop];
    return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(real) : v;
  },
});

export async function closeDb() {
  if (globalForDb.__db) await globalForDb.__db.destroy();
  globalForDb.__db = undefined;
  globalForDb.__pool = undefined;
}

export type { DB };
