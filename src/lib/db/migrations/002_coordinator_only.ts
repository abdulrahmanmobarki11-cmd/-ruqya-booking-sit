import { sql, type Kysely } from "kysely";

/** حسب قرار صاحب الخدمة: دور واحد فقط «منسق» بصلاحيات كاملة؛ إلغاء دوري «مدير» و«مشاهد تقارير». */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    UPDATE users SET role = 'coordinator', extra_permissions = '{}';
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
    ALTER TABLE users ALTER COLUMN role SET DEFAULT 'coordinator';
    ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role = 'coordinator');
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
    ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin','coordinator','viewer'));
  `.execute(db);
}
