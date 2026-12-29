import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { runMigrations } from '../src/db.js';
import { meta } from '../src/generated/meta.js';
import { scopeFor } from '../src/runtime.js';
import { start, type Client, type Harness } from './helpers.js';

let h: Harness, c: Client; const e = [...meta.entities].sort((a, b) => a.fields.filter(f => f.type === 'ref').length - b.fields.filter(f => f.type === 'ref').length).find(x => meta.roles.some(r => scopeFor(meta, r.id, x.id, 'create') !== 'none'))!;
const count = async (t: string) => Number((await h.db.execute(sql`select count(*) as n from ${sql.identifier(t)}`)).rows[0]!.n);
beforeAll(async () => { h = await start(); c = await h.signIn(meta.roles.find(r => scopeFor(meta, r.id, e.id, 'create') !== 'none')!.id); }); afterAll(() => h.stop());

describe('database', () => {
  it('has every table, and migrations can run again safely', async () => { await runMigrations(h.db); const t = (await h.db.execute(sql`select tablename from pg_tables where schemaname = 'public'`)).rows.map(r => r.tablename); for (const x of ['users', 'sessions', 'audit_log', ...meta.entities.map(m => m.id)]) expect(t).toContain(x); });
});
describe('audit trail', () => {
  it('records each change with who, what and when', async () => {
    const r = await c.send('POST', `/api/${e.id}`, await h.values(e, c.id)); expect(r.status, JSON.stringify(r.body)).toBe(201);
    const a = (await h.db.execute(sql`select * from audit_log where record_id = ${r.body.id}`)).rows; expect(a).toHaveLength(1); expect(a[0]).toMatchObject({ actor_id: c.id, action: 'create', entity: e.id, before: null }); expect((a[0]!.after as any).id).toBe(r.body.id); expect(a[0]!.request_id).toBe(r.headers['x-request-id']);
  });
  it('records nothing when a change is refused', async () => { const n = await count('audit_log'); expect((await c.send('POST', `/api/${e.id}`, { nonsense: 1 })).status).toBe(400); expect(await count('audit_log')).toBe(n); });
  it('undoes the change when the audit record cannot be written', async () => {
    const fresh = await h.signIn(c.role); const v = await h.values(e, fresh.id); const n = await count(e.id);
    await h.db.execute(sql`create function fail() returns trigger language plpgsql as $$ begin raise exception 'stop'; end $$`); await h.db.execute(sql`create trigger fail before insert on audit_log for each row execute function fail()`);
    try { const r = await fresh.send('POST', `/api/${e.id}`, v); expect(r.status, JSON.stringify(r.body)).toBe(500); expect(await count(e.id)).toBe(n); } finally { await h.db.execute(sql`drop trigger fail on audit_log`); }
  });
  it('cannot be edited or deleted', async () => { await expect(h.db.execute(sql`update audit_log set action = 'x'`)).rejects.toThrow(); await expect(h.db.execute(sql`delete from audit_log`)).rejects.toThrow(); });
});
describe('operations', () => {
  it('reports health and readiness', async () => { expect((await h.app.inject('/health')).json()).toEqual({ status: 'ok' }); expect((await h.app.inject('/ready')).json()).toEqual({ status: 'ready' }); });
  it('recovers when the database drops its connections', async () => {
    await h.db.execute(sql`select 1`); const { Client } = await import('pg').then(m => m.default); const k = new Client({ connectionString: process.env.TEST_DATABASE_URL }); await k.connect();
    const name = (await h.db.execute(sql`select current_database() as n`)).rows[0]!.n; await k.query('select pg_terminate_backend(pid) from pg_stat_activity where datname = $1', [name]); await k.end(); await new Promise(r => setTimeout(r, 200));
    expect((await h.app.inject('/ready')).statusCode).toBe(200);
  });
  it('uses one error format, with a request id', async () => {
    const bad = await h.app.inject({ method: 'POST', url: '/api/auth/login', payload: '{', headers: { 'content-type': 'application/json' } });
    for (const r of [await h.app.inject('/nope'), await h.app.inject('/api/auth/me'), bad]) { expect(r.json().error).toMatchObject({ code: expect.any(String), message: expect.any(String), requestId: r.headers['x-request-id'] }); }
    expect(bad.statusCode).toBe(400);
  });
  it('writes structured logs without secrets', async () => { await c.send('GET', '/api/auth/me'); expect(h.logs.length).toBeGreaterThan(0); for (const l of h.logs) JSON.parse(l); const all = h.logs.join(''); expect(all).toContain('"reqId"'); expect(all).not.toContain(c.cookie); expect(all).not.toContain(c.csrf); });
  it('sends security headers', async () => { const r = await h.app.inject('/health'); expect(r.headers['x-content-type-options']).toBe('nosniff'); expect(r.headers['content-security-policy']).toBeTruthy(); });
});
describe('input checks', () => {
  it.each(meta.entities)('$id refuses unknown fields, wrong types and bad ids', async x => {
    const role = meta.roles.find(r => scopeFor(meta, r.id, x.id, 'create') !== 'none'); if (!role) return; const p = await h.signIn(role.id);
    expect((await p.send('POST', `/api/${x.id}`, { ...await h.values(x, p.id), extra: 1 })).status).toBe(400);
    expect((await p.send('POST', `/api/${x.id}`, Object.fromEntries(x.fields.map(f => [f.id, { a: 1 }])))).status).toBe(400);
    if (scopeFor(meta, role.id, x.id, 'read') !== 'none') expect((await p.send('GET', `/api/${x.id}/not-an-id`)).status).toBe(400);
  });
});
