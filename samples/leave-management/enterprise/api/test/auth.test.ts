import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createFirstAdmin } from '../src/auth.js';
import { readEnv } from '../src/env.js';
import { meta } from '../src/generated/meta.js';
import { ORIGIN, PASSWORD, start, type Harness } from './helpers.js';

let h: Harness; const role = meta.roles[0]!.id, admin = meta.roles.find(r => r.isAdmin)!.id;
beforeAll(async () => { h = await start(); }); afterAll(() => h.stop());
const login = (email: string, password: string, ip = '10.9.0.1', headers = {}) => h.app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password }, remoteAddress: ip, headers });

describe('authentication', () => {
  it('creates the first administrator once, and only when nobody exists', async () => {
    const env = readEnv({ DATABASE_URL: 'x', ADMIN_EMAIL: 'First@example.com', ADMIN_PASSWORD: 'a long password here' });
    await createFirstAdmin(h.db, env); await createFirstAdmin(h.db, { ...env, ADMIN_EMAIL: 'second@example.com' });
    const r = await h.db.execute(sql`select email, role, password_hash from users`); expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ email: 'first@example.com', role: admin }); expect(r.rows[0]!.password_hash).toMatch(/^\$argon2id\$/);
  });
  it('signs in with a protected cookie, and stores only a hash of the token', async () => {
    const u = await h.addUser(role); const r = await login(u.email, PASSWORD); expect(r.statusCode).toBe(200);
    const c = r.cookies[0]!; expect(c).toMatchObject({ httpOnly: true, sameSite: 'Strict' }); expect(r.body).not.toContain('argon2');
    const s = await h.db.execute(sql`select token_hash from sessions where user_id = ${u.id}`); expect(s.rows[0]!.token_hash).not.toBe(c.value);
  });
  it('refuses a wrong password and an unknown address in the same way', async () => {
    const u = await h.addUser(role); const a = await login(u.email, 'wrong password!'), b = await login('nobody@example.com', PASSWORD);
    expect([a.statusCode, b.statusCode]).toEqual([401, 401]); expect(a.json().error.message).toBe(b.json().error.message);
  });
  it('refuses requests without a session', async () => {
    for (const url of ['/api/auth/me', '/api/directory', '/api/users', '/api/audit', ...meta.entities.map(e => `/api/${e.id}`)]) expect((await h.app.inject({ url })).statusCode, url).toBe(401);
  });
  it('ends the session on sign-out', async () => { const c = await h.signIn(role); expect((await c.send('POST', '/api/auth/logout')).status).toBe(204); expect((await c.send('GET', '/api/auth/me')).status).toBe(401); });
  it('refuses an expired session', async () => { const c = await h.signIn(role); await h.db.execute(sql`update sessions set expires_at = now() - interval '1 second' where user_id = ${c.id}`); expect((await c.send('GET', '/api/auth/me')).status).toBe(401); });
  it('needs the CSRF token, and refuses other sites', async () => {
    const c = await h.signIn(role); expect((await c.send('POST', '/api/auth/logout', undefined, { 'x-csrf-token': 'wrong' })).body.error.code).toBe('bad_csrf');
    expect((await c.send('POST', '/api/auth/logout', undefined, { origin: 'https://evil.example' })).body.error.code).toBe('bad_origin');
    const u = await h.addUser(role); expect((await login(u.email, PASSWORD, '10.9.0.2', { origin: 'https://evil.example' })).statusCode).toBe(403); expect((await login(u.email, PASSWORD, '10.9.0.2', { origin: ORIGIN })).statusCode).toBe(200);
  });
  it('limits repeated sign-in attempts', async () => { let last = 0; for (let i = 0; i < 11; i++) last = (await login('x@example.com', 'nope nope nope', '10.9.0.3')).statusCode; expect(last).toBe(429); });
});
describe('managing people', () => {
  it('is for administrators only', async () => { for (const r of meta.roles) { const c = await h.signIn(r.id); expect((await c.send('GET', '/api/users')).status, r.id).toBe(r.isAdmin ? 200 : 403); expect((await c.send('GET', '/api/audit')).status, r.id).toBe(r.isAdmin ? 200 : 403); } });
  it('signs a person out at once when they are blocked', async () => { const a = await h.signIn(admin), c = await h.signIn(role); expect((await a.send('PATCH', `/api/users/${c.id}`, { active: false })).status).toBe(200); expect((await c.send('GET', '/api/auth/me')).status).toBe(401); });
  it('keeps at least one administrator', async () => { const a = await h.signIn(admin); await h.db.execute(sql`update users set active = false where role = ${admin} and id <> ${a.id}`); expect((await a.send('PATCH', `/api/users/${a.id}`, { active: false })).body.error.code).toBe('last_admin'); });
  it('never returns a password hash', async () => { const a = await h.signIn(admin); const r = await a.send('POST', '/api/users', { name: 'New', email: 'new@example.com', role, password: PASSWORD }); expect(r.status).toBe(201); expect(JSON.stringify([r.body, (await a.send('GET', '/api/users')).body, (await a.send('GET', '/api/audit')).body])).not.toMatch(/argon2|passwordHash/); });
});
