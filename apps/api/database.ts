import { mkdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

type Row = Record<string, unknown>;

interface Queryable {
  query<T extends Row = Row>(sql: string, values?: unknown[]): Promise<{ rows: T[] }>;
}

interface Transaction extends Queryable {
  exec(sql: string): Promise<unknown>;
}

export interface Database extends Queryable {
  close(): Promise<void>;
  transaction<T>(run: (tx: Transaction) => Promise<T>): Promise<T>;
}

const migrations: [number, URL][] = [
  [1, new URL("../../db/migrations/001_company_site.sql", import.meta.url)],
  [2, new URL("../../db/migrations/002_admin_sessions.sql", import.meta.url)],
  [3, new URL("../../db/migrations/003_headline_accent.sql", import.meta.url)],
  [4, new URL("../../db/migrations/004_company_contact.sql", import.meta.url)],
  [5, new URL("../../db/migrations/005_english_content.sql", import.meta.url)],
  [6, new URL("../../db/migrations/006_services.sql", import.meta.url)],
  [7, new URL("../../db/migrations/007_admin_access.sql", import.meta.url)],
  [8, new URL("../../db/migrations/008_account_passwords.sql", import.meta.url)],
  [9, new URL("../../db/migrations/009_project_content.sql", import.meta.url)],
  [10, new URL("../../db/migrations/010_department_hierarchy.sql", import.meta.url)],
  [11, new URL("../../db/migrations/011_resource_project_images.sql", import.meta.url)],
  [12, new URL("../../db/migrations/012_company_logo.sql", import.meta.url)],
  [13, new URL("../../db/migrations/013_website_content.sql", import.meta.url)],
  [14, new URL("../../db/migrations/014_website_typography.sql", import.meta.url)],
];

export async function connectDatabase({ connectionString, localPath }: { connectionString?: string; localPath: string }): Promise<Database> {
  if (!connectionString && localPath !== "memory://") await mkdir(localPath, { recursive: true });
  const db = connectionString ? postgres(connectionString) : new PGlite(localPath);
  try {
    await migrate(db, Boolean(connectionString));
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

function postgres(connectionString: string): Database {
  const pool = new pg.Pool({ connectionString });
  return {
    query: (sql, values) => pool.query(sql, values),
    close: () => pool.end(),
    async transaction(run) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await run({ query: client.query.bind(client), exec: client.query.bind(client) });
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

async function migrate(db: Database, useAdvisoryLock: boolean) {
  await db.transaction(async (tx) => {
    if (useAdvisoryLock) await tx.query("SELECT pg_advisory_xact_lock($1)", [742783649]);
    await tx.exec("CREATE TABLE IF NOT EXISTS schema_migrations (version integer PRIMARY KEY)");
    const { rows } = await tx.query<{ version: number }>("SELECT version FROM schema_migrations");
    const alreadyApplied = new Set(rows.map((row) => row.version));

    for (const [version, url] of migrations) {
      if (alreadyApplied.has(version)) continue;
      await tx.exec(await readFile(url, "utf8"));
      await tx.query("INSERT INTO schema_migrations (version) VALUES ($1)", [version]);
    }
  });
}
