import { existsSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';

export const MIGRATIONS = [`
create table projects (id uuid primary key default gen_random_uuid(), name text not null, prompt text not null, stage text not null default 'new', assessment jsonb, answers jsonb, enterprise jsonb, created_at timestamptz not null default now());
create table messages (id bigserial primary key, project_id uuid not null references projects on delete cascade, role text not null check (role in ('user','assistant','error')), content text not null, created_at timestamptz not null default now());
create table spec_versions (id uuid primary key default gen_random_uuid(), project_id uuid not null references projects on delete cascade, number int not null, spec jsonb not null, status text not null default 'draft' check (status in ('draft','proposed','confirmed','discarded')), plan jsonb, note text not null default '', created_at timestamptz not null default now(), confirmed_at timestamptz, unique (project_id, number));
create table app_versions (id uuid primary key default gen_random_uuid(), project_id uuid not null references projects on delete cascade, number int not null, spec_id uuid not null references spec_versions, state jsonb not null, commit_hash text not null, note text not null, checks jsonb not null, repairs int not null default 0, fallbacks jsonb not null default '[]', created_at timestamptz not null default now(), unique (project_id, number));
create table jobs (id uuid primary key default gen_random_uuid(), project_id uuid not null references projects on delete cascade, kind text not null, status text not null default 'running' check (status in ('running','done','failed','stopped')), error text, checks jsonb, cost_usd double precision not null default 0, started_at timestamptz not null default now(), ended_at timestamptz);
create unique index one_running_job on jobs (project_id) where status = 'running';
create table job_events (id bigserial primary key, job_id uuid not null references jobs on delete cascade, text text not null, at timestamptz not null default now());
create table model_calls (id bigserial primary key, job_id uuid not null references jobs on delete cascade, provider text not null, model text not null, task text not null, attempt int not null, input_tokens int not null, output_tokens int not null, cache_read_tokens int not null, cache_write_tokens int not null, cost_usd double precision, ms int not null, ok boolean not null, error text, at timestamptz not null default now());
`];

export async function migrate(pool: pg.Pool) {
  const c = await pool.connect();
  try {
    await c.query('select pg_advisory_lock(815001)'); await c.query('create table if not exists migrations (number int primary key, at timestamptz not null default now())');
    const done = new Set((await c.query('select number from migrations')).rows.map(r => r.number));
    for (const [i, sql] of MIGRATIONS.entries()) if (!done.has(i + 1)) { await c.query('begin'); try { await c.query(sql); await c.query('insert into migrations (number) values ($1)', [i + 1]); await c.query('commit'); } catch (e) { await c.query('rollback'); throw e; } }
  } finally { await c.query('select pg_advisory_unlock(815001)').catch(() => {}); c.release(); }
}

export interface Database { pool: pg.Pool; adminUrl: string; stop(): Promise<void> }
/** Uses DATABASE_URL if given, otherwise a real PostgreSQL that comes with the tool. */
export async function openDatabase(o: { url?: string; dataDir: string; port: number }): Promise<Database> {
  let url = o.url; let stop = async () => {};
  if (!url) {
    const { default: Embedded } = await import('embedded-postgres'); const dir = join(o.dataDir, 'postgres'); const errors: string[] = [];
    // Listens on this computer only. The password keeps out other software running here as well.
    const { readFile, writeFile, mkdir } = await import('node:fs/promises'); const { randomBytes } = await import('node:crypto'); await mkdir(o.dataDir, { recursive: true });
    const secret = join(o.dataDir, 'postgres-password'); if (!existsSync(secret)) await writeFile(secret, randomBytes(24).toString('hex'), { mode: 0o600 }); const password = await readFile(secret, 'utf8');
    const server = new Embedded({ databaseDir: dir, user: 'postgres', password, port: o.port, persistent: true, initdbFlags: ['--encoding=UTF8', '--locale=C'], createPostgresUser: process.getuid?.() === 0, postgresFlags: ['-c', 'listen_addresses=127.0.0.1'], onLog: () => {}, onError: e => { errors.push(String(e)); } });
    try { if (!existsSync(join(dir, 'PG_VERSION'))) await server.initialise(); await server.start(); } catch (e) { throw new Error(`The bundled PostgreSQL did not start on port ${o.port}. Set APPFORGE_PG_PORT to a free port, or DATABASE_URL to your own server.${process.getuid?.() === 0 ? ' PostgreSQL cannot run as root: use an ordinary user account if you can.' : process.platform === 'win32' ? ' On Windows, use an ordinary PowerShell window, not one opened as administrator.' : ''}\n${errors.join('').slice(-800) || e}`); }
    url = `postgres://postgres:${password}@127.0.0.1:${o.port}/postgres`; stop = () => server.stop();
  }
  const pool = new pg.Pool({ connectionString: url, max: 10 }); pool.on('error', () => {}); await migrate(pool);
  return { pool, adminUrl: url, stop: async () => { await pool.end(); await stop(); } };
}
