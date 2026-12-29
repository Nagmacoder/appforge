import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import { and, eq, gt, lt, ne, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { audit } from './audit.js';
import { editUserSchema, idSchema, loginSchema, newUserSchema, parse } from './contracts.js';
import type { Db } from './db.js';
import type { Env } from './env.js';
import { meta } from './generated/meta.js';
import { auditLog, sessions, users } from './platform.js';
import { AppError } from './runtime.js';

export interface Person { id: string; name: string; email: string; role: string }
declare module 'fastify' { interface FastifyRequest { person: Person | null; csrf: string | null } }

export const COOKIE = 'session';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
export const hashPassword = (p: string) => hash(p, { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
export const isAdmin = (role: string) => !!meta.roles.find(r => r.id === role)?.isAdmin;
export const signedIn = (r: FastifyRequest): Person => { if (!r.person) throw new AppError('signed_out', 'Please sign in', 401); return r.person; };
const adminOnly = (r: FastifyRequest) => { const p = signedIn(r); if (!isAdmin(p.role)) throw new AppError('forbidden', 'You do not have permission to do that', 403); return p; };
const duplicate = (e: unknown) => { const x = e as { code?: string; cause?: { code?: string } }; if ((x.code ?? x.cause?.code) === '23505') throw new AppError('invalid', 'That email address is already used', 409, { email: 'That email address is already used' }); throw e; };

/** Creates the first administrator, only while there are no people at all. */
export async function createFirstAdmin(db: Db, env: Env) {
  if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) return;
  const passwordHash = await hashPassword(env.ADMIN_PASSWORD);
  await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(724001)`);
    if ((await tx.select({ id: users.id }).from(users).limit(1)).length) return;
    const [u] = await tx.insert(users).values({ name: 'Administrator', email: env.ADMIN_EMAIL!.toLowerCase(), role: meta.roles.find(r => r.isAdmin)!.id, passwordHash }).returning();
    await audit(tx, { actorId: null, action: 'create', entity: 'user', recordId: u!.id, after: { email: u!.email, role: u!.role }, requestId: 'startup' });
  });
}

export async function authRoutes(app: FastifyInstance, { db, env }: { db: Db; env: Env }) {
  const origin = new URL(env.PUBLIC_URL).origin; const secure = origin.startsWith('https:');
  const dummy = await hashPassword(randomBytes(16).toString('hex'));
  app.decorateRequest('person', null); app.decorateRequest('csrf', null);

  app.addHook('onRequest', async req => {
    const token = req.cookies[COOKIE];
    if (token) {
      const [s] = await db.select({ csrf: sessions.csrf, id: users.id, name: users.name, email: users.email, role: users.role }).from(sessions).innerJoin(users, eq(users.id, sessions.userId))
        .where(and(eq(sessions.tokenHash, sha(token)), gt(sessions.expiresAt, new Date()), eq(users.active, true)));
      if (s) { req.person = { id: s.id, name: s.name, email: s.email, role: s.role }; req.csrf = s.csrf; }
    }
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
    if (req.headers.origin && req.headers.origin !== origin) throw new AppError('bad_origin', 'This request came from another site', 403);
    if (req.url.split('?')[0] === '/api/auth/login') return;
    signedIn(req); const sent = Buffer.from(String(req.headers['x-csrf-token'] ?? '')), want = Buffer.from(req.csrf!);
    if (sent.length !== want.length || !timingSafeEqual(sent, want)) throw new AppError('bad_csrf', 'Reload the page and try again', 403);
  });

  app.post('/api/auth/login', { config: { rateLimit: { max: 10, timeWindow: '5 minutes' } } }, async (req, reply) => {
    const body = parse(loginSchema, req.body); const email = body.email.toLowerCase();
    const [u] = await db.select().from(users).where(eq(users.email, email));
    // Always do the same work, so timing does not reveal which addresses exist.
    const good = await verify(u?.passwordHash ?? dummy, body.password);
    if (!u || !good || !u.active) { req.log.warn({ event: 'login_failed' }, 'Sign-in failed'); throw new AppError('bad_login', 'Wrong email address or password', 401); }
    const token = randomBytes(32).toString('base64url'), csrf = randomBytes(24).toString('base64url');
    await db.transaction(async tx => {
      await tx.delete(sessions).where(lt(sessions.expiresAt, new Date()));
      await tx.insert(sessions).values({ tokenHash: sha(token), userId: u.id, csrf, expiresAt: new Date(Date.now() + env.SESSION_HOURS * 3_600_000) });
      await audit(tx, { actorId: u.id, action: 'login', entity: 'user', recordId: u.id, requestId: req.id });
    });
    reply.setCookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure, path: '/', maxAge: env.SESSION_HOURS * 3600 });
    return { user: { id: u.id, name: u.name, email: u.email, role: u.role }, csrf };
  });
  app.post('/api/auth/logout', async (req, reply) => {
    const p = signedIn(req);
    await db.transaction(async tx => { await tx.delete(sessions).where(eq(sessions.tokenHash, sha(req.cookies[COOKIE]!))); await audit(tx, { actorId: p.id, action: 'logout', entity: 'user', recordId: p.id, requestId: req.id }); });
    reply.clearCookie(COOKIE, { path: '/' }); return reply.code(204).send();
  });
  app.get('/api/auth/me', async req => ({ user: signedIn(req), csrf: req.csrf }));
  // Names are needed to show who owns a record. Email addresses are for administrators.
  app.get('/api/directory', async req => {
    const p = signedIn(req); const all = await db.select({ id: users.id, name: users.name, email: users.email, role: users.role }).from(users).where(eq(users.active, true)).orderBy(users.name);
    return all.map(u => (isAdmin(p.role) || u.id === p.id ? u : { ...u, email: '' }));
  });

  const view = { id: users.id, name: users.name, email: users.email, role: users.role, active: users.active };
  app.get('/api/users', async req => { adminOnly(req); return db.select(view).from(users).orderBy(users.name); });
  app.post('/api/users', async (req, reply) => {
    const p = adminOnly(req); const { password, ...b } = parse(newUserSchema, req.body); const passwordHash = await hashPassword(password);
    const out = await db.transaction(async tx => {
      const [u] = await tx.insert(users).values({ ...b, email: b.email.toLowerCase(), passwordHash }).returning(view);
      await audit(tx, { actorId: p.id, action: 'create', entity: 'user', recordId: u!.id, after: u, requestId: req.id }); return u;
    }).catch(duplicate);
    return reply.code(201).send(out);
  });
  app.patch<{ Params: { id: string } }>('/api/users/:id', async req => {
    const p = adminOnly(req); const id = parse(idSchema, req.params.id); const { password, ...b } = parse(editUserSchema, req.body);
    const change = { ...b, ...(password && { passwordHash: await hashPassword(password) }) };
    if (!Object.keys(change).length) throw new AppError('invalid', 'Nothing to change', 400);
    return db.transaction(async tx => {
      await tx.execute(sql`select pg_advisory_xact_lock(724002)`);
      const [before] = await tx.select(view).from(users).where(eq(users.id, id)).for('update'); if (!before) throw new AppError('not_found', 'Person not found', 404);
      const after = { ...before, ...b };
      if (isAdmin(before.role) && before.active && !(isAdmin(after.role) && after.active)) {
        const others = await tx.select({ role: users.role }).from(users).where(and(ne(users.id, id), eq(users.active, true)));
        if (!others.some(o => isAdmin(o.role))) throw new AppError('last_admin', 'There must always be one active administrator', 409);
      }
      const [u] = await tx.update(users).set(change).where(eq(users.id, id)).returning(view);
      // A new role, password or a block takes effect at once.
      if (password || b.active === false || (b.role && b.role !== before.role)) await tx.delete(sessions).where(eq(sessions.userId, id));
      await audit(tx, { actorId: p.id, action: 'update', entity: 'user', recordId: id, before, after: { ...u, ...(password && { passwordChanged: true }) }, requestId: req.id });
      return u;
    });
  });
  app.get('/api/audit', async req => { adminOnly(req); return db.select().from(auditLog).orderBy(sql`${auditLog.at} desc`).limit(200); });
}
