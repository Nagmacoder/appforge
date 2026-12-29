import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { buildApp } from '../src/app.js';
import { COOKIE, hashPassword } from '../src/auth.js';
import { connect, runMigrations } from '../src/db.js';
import { readEnv } from '../src/env.js';
import { meta } from '../src/generated/meta.js';
import { tables } from '../src/generated/schema.js';
import { users } from '../src/platform.js';
import { entityOf, type EntityMeta, type FieldMeta } from '../src/runtime.js';

export const PASSWORD = 'correct horse battery'; export const ORIGIN = 'http://localhost:8080';
export interface Client { id: string; role: string; cookie: string; csrf: string; send(method: string, url: string, body?: unknown, headers?: Record<string, string>): Promise<{ status: number; body: any; headers: Record<string, unknown> }> }

/** Every test file gets its own new, empty PostgreSQL database. */
export async function start() {
  const admin = process.env.TEST_DATABASE_URL; if (!admin) throw new Error('Set TEST_DATABASE_URL to a PostgreSQL server where databases may be created');
  const name = `test_${randomBytes(6).toString('hex')}`; const c = new pg.Client({ connectionString: admin }); await c.connect(); await c.query(`create database "${name}"`);
  const url = new URL(admin); url.pathname = `/${name}`; const { db, pool } = connect(url.href); await runMigrations(db);
  const logs: string[] = [];
  const app = await buildApp({ db, env: readEnv({ DATABASE_URL: url.href, PUBLIC_URL: ORIGIN, LOG_LEVEL: 'info' }), logTo: { write: s => { logs.push(s); } } });
  const passwordHash = await hashPassword(PASSWORD); let n = 0;
  const addUser = async (role: string) => { const [u] = await db.insert(users).values({ name: `Person ${++n}`, email: `p${n}@example.com`, role, passwordHash }).returning(); return u!; };
  const signIn = async (role: string): Promise<Client> => {
    const u = await addUser(role);
    const r = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: u.email, password: PASSWORD }, remoteAddress: `10.0.${n >> 8}.${n & 255}` });
    if (r.statusCode !== 200) throw new Error(r.body); const cookie = r.cookies.find(x => x.name === COOKIE)!.value, csrf = r.json().csrf as string;
    return { id: u.id, role, cookie, csrf, send: async (method, path, body, headers = {}) => {
      const x = await app.inject({ method: method as 'GET', url: path, payload: body as object, cookies: { [COOKIE]: cookie }, headers: { origin: ORIGIN, 'x-csrf-token': csrf, ...headers } });
      return { status: x.statusCode, body: x.body ? x.json() : null, headers: x.headers };
    } };
  };
  let seq = 0;
  const value = (f: FieldMeta, i: number): unknown => {
    switch (f.type) {
      case 'number': case 'integer': return f.unique ? (f.min ?? 0) + i : f.max ?? Math.max(100, f.min ?? 0);
      case 'boolean': return true;
      case 'enum': return f.options![0];
      case 'email': return `c${i}@example.com`; case 'url': return `https://example.com/${i}`;
      default: return `Sample ${i}`;
    }
  };
  /** Valid values, creating any linked records first. People who own both records match. */
  const values = async (e: EntityMeta, owner: string): Promise<Record<string, unknown>> => {
    const i = ++seq; let d = 0; const v: Record<string, unknown> = {};
    for (const f of e.fields) {
      if (f.type === 'user') v[f.id] = owner;
      else if (f.type === 'ref') { if (f.required || meta.workflows.some(w => w.entity === e.id && w.transitions.some(t => t.effects.some(x => x.ref === f.id)))) v[f.id] = await linked(f.ref!, owner); else v[f.id] = null; }
      else if (f.type === 'date') v[f.id] = new Date(Date.now() + (30 + d++) * 86_400_000).toISOString().slice(0, 10);
      else if (f.type === 'datetime') v[f.id] = new Date(Date.now() + (30 + d++) * 86_400_000).toISOString();
      else v[f.id] = value(f, i);
    }
    return v;
  };
  const kept = new Map<string, string>();
  const linked = async (entity: string, owner: string): Promise<string> => { const k = `${entity}/${owner}`; if (!kept.has(k)) kept.set(k, await insert(entity, owner)); return kept.get(k)!; };
  const insert = async (entity: string, owner: string, status?: string): Promise<string> => {
    const e = entityOf(meta, entity); const v = await values(e, owner); const id = randomUUID(); const w = meta.workflows.find(x => x.entity === entity);
    for (const f of e.fields) if (f.type === 'datetime' && v[f.id]) v[f.id] = new Date(String(v[f.id]));
    // A record limited to one per person is replaced rather than duplicated.
    const one = e.fields.find(f => f.unique && f.type === 'user'); if (one) { const other = await addUser(meta.roles[0]!.id); if ([...kept.keys()].includes(`${entity}/${owner}`)) v[one.id] = other.id; else kept.set(`${entity}/${owner}`, id); }
    await db.insert(tables[entity]!).values({ ...v, id, ...(w && { status: status ?? w.initial }) }); return id;
  };
  const stop = async () => { await app.close(); await pool.end(); await c.query(`drop database "${name}" with (force)`); await c.end(); };
  return { app, db, pool, logs, addUser, signIn, values, insert, stop };
}
export type Harness = Awaited<ReturnType<typeof start>>;
