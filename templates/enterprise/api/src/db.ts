import { fileURLToPath } from 'node:url';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

// Return dates as plain YYYY-MM-DD text, so time zones cannot shift them.
pg.types.setTypeParser(1082, v => v);
export type Db = NodePgDatabase;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export function connect(url: string) {
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  // An idle connection fails when the database restarts. The pool replaces it, so this must not stop the API.
  pool.on('error', e => { console.error(JSON.stringify({ level: 50, time: Date.now(), msg: 'Database connection lost', code: (e as { code?: string }).code })); });
  return { db: drizzle(pool), pool };
}
export const runMigrations = (db: Db) => migrate(db, { migrationsFolder: fileURLToPath(new URL('../migrations', import.meta.url)) });
