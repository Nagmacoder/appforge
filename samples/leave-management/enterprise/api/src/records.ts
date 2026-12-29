// Create, read, update, delete and workflow steps for every kind of record.
import { and, eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { audit } from './audit.js';
import { signedIn, type Person } from './auth.js';
import { idSchema, inputSchema, pageSchema, parse } from './contracts.js';
import type { Db, Tx } from './db.js';
import { meta } from './generated/meta.js';
import { tables } from './generated/schema.js';
import { users } from './platform.js';
import { AppError, allowed, checkRules, effectValue, entityOf, fieldError, inputFields, isEditable, scopeFor, transitionsFor, validate, workflowOf, type EntityMeta, type Rec } from './runtime.js';

const denied = () => new AppError('forbidden', 'You do not have permission to do that', 403);
const table = (entity: string) => { const t = tables[entity]; if (!t) throw new AppError('not_found', 'Not found', 404); return t; };
/** Dates become text and numbers stay numbers, as the contract says. */
const out = (row: Record<string, unknown>): Rec => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v])) as Rec;
const toDb = (e: EntityMeta, r: Record<string, unknown>) => Object.fromEntries(e.fields.map(f => [f.id, f.type === 'datetime' && r[f.id] ? new Date(String(r[f.id])) : r[f.id] ?? null]));

function translate(e: EntityMeta | null, err: unknown): never {
  const x = err as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } }; const code = x.code ?? x.cause?.code, name = x.constraint ?? x.cause?.constraint ?? '';
  if (code === '23505') { const f = e?.fields.find(y => name === `${e.id}_${y.id}_unique`); throw new AppError('invalid', 'Check the highlighted fields', 400, f ? { [f.id]: `${f.label} is already used` } : undefined); }
  if (code === '23503') throw new AppError('in_use', 'Other records still use this', 409);
  if (code === '40P01' || code === '40001') throw new AppError('busy', 'Someone else was changing this. Try again.', 409);
  throw err;
}

export async function recordRoutes(app: FastifyInstance, { db }: { db: Db }) {
  const load = async (tx: Tx | Db, entity: string, id: unknown, lock = false): Promise<Rec | null> => {
    if (!id) return null; const t = table(entity); const q = tx.select().from(t).where(eq(t.id, String(id)));
    const [r] = await (lock ? q.for('update') : q); return r ? out(r) : null;
  };
  const visible = async (tx: Tx | Db, who: Person, entity: string, id: string, lock = false) => {
    const r = await load(tx, entity, parse(idSchema, id), lock);
    // Records a person may not see look the same as records that do not exist.
    if (!r || !allowed(meta, who, entity, 'read', r)) throw new AppError('not_found', `${entityOf(meta, entity).name} not found`, 404);
    return r;
  };
  /** Loads linked records and locks them, in a fixed order, so rules cannot be beaten by two requests at once. */
  const links = async (tx: Tx, e: EntityMeta, rec: Record<string, unknown>, trigger: string) => {
    const w = workflowOf(meta, e.id)?.transitions.find(t => t.id === trigger);
    const used = new Set([...meta.rules.filter(r => r.entity === e.id && r.on.includes(trigger)).flatMap(r => [r.left, r.right]), ...(w?.effects.map(x => x.by) ?? [])].flatMap(o => (o.kind === 'related' ? [o.ref] : [])).concat(w?.effects.map(x => x.ref) ?? []));
    const cache = new Map<string, Rec | null>();
    const keys = [...used].map(ref => ({ ref, entity: e.fields.find(f => f.id === ref)!.ref!, id: String(rec[ref] ?? '') })).filter(k => k.id).sort((a, b) => (a.entity + a.id).localeCompare(b.entity + b.id));
    for (const k of keys) { const at = `${k.entity}/${k.id}`; if (!cache.has(at)) cache.set(at, await load(tx, k.entity, k.id, true)); }
    return (ref: string) => cache.get(`${e.fields.find(f => f.id === ref)?.ref}/${String(rec[ref] ?? '')}`) ?? null;
  };
  const prepare = async (tx: Tx, who: Person, e: EntityMeta, action: 'create' | 'update', body: Record<string, unknown>, before?: Rec) => {
    const may = new Set(inputFields(meta, who.role, e.id, action).map(f => f.id)); const rec: Record<string, unknown> = { ...before };
    for (const f of e.fields) if (may.has(f.id) && f.id in body) rec[f.id] = body[f.id] === '' ? null : body[f.id];
    if (!before && e.ownerField && scopeFor(meta, who.role, e.id, 'create') === 'own') rec[e.ownerField] = who.id;
    for (const f of e.fields) rec[f.id] ??= f.type === 'boolean' ? false : null;
    const bad = validate(e, rec);
    for (const f of e.fields) {
      if (bad[f.id] || rec[f.id] === null || before?.[f.id] === rec[f.id]) continue;
      if (f.type === 'user' && !(await tx.select({ id: users.id }).from(users).where(and(eq(users.id, String(rec[f.id])), eq(users.active, true)))).length) bad[f.id] = `${f.label} is not a known person`;
      if (f.type === 'ref') { const r = await load(tx, f.ref!, rec[f.id]); if (!r || !allowed(meta, who, f.ref!, 'read', r)) bad[f.id] = `${f.label} was not found`; }
    }
    if (Object.keys(bad).length) throw new AppError('invalid', 'Check the highlighted fields', 400, bad);
    checkRules(meta, e.id, action, rec, await links(tx, e, rec, action));
    return rec;
  };

  for (const e of meta.entities) {
    const t = table(e.id); const url = `/api/${e.id}`; const w = workflowOf(meta, e.id);
    app.get(url, async (req, reply) => {
      const who = signedIn(req); const scope = scopeFor(meta, who.role, e.id, 'read'); if (scope === 'none') throw denied();
      const { limit, offset } = parse(pageSchema, req.query); const where = scope === 'own' ? eq(t[e.ownerField!]!, who.id) : undefined;
      const [n] = await db.select({ n: sql<number>`count(*)::int` }).from(t).where(where); reply.header('x-total-count', n!.n);
      return (await db.select().from(t).where(where).orderBy(sql`${t.createdAt} desc, ${t.id}`).limit(limit).offset(offset)).map(out);
    });
    app.get<{ Params: { id: string } }>(`${url}/:id`, async req => visible(db, signedIn(req), e.id, req.params.id));
    app.post(url, async (req, reply) => {
      const who = signedIn(req); if (scopeFor(meta, who.role, e.id, 'create') === 'none') throw denied(); const body = parse(inputSchema(e), req.body, e);
      const made = await db.transaction(async tx => {
        const rec = await prepare(tx, who, e, 'create', body);
        const [row] = await tx.insert(t).values({ ...toDb(e, rec), ...(w && { status: w.initial }) }).returning(); const after = out(row!);
        await audit(tx, { actorId: who.id, action: 'create', entity: e.id, recordId: after.id, after, requestId: req.id }); return after;
      }).catch(x => translate(e, x));
      return reply.code(201).send(made);
    });
    app.patch<{ Params: { id: string } }>(`${url}/:id`, async req => {
      const who = signedIn(req); const body = parse(inputSchema(e), req.body, e);
      return db.transaction(async tx => {
        const before = await visible(tx, who, e.id, req.params.id, true); if (!allowed(meta, who, e.id, 'update', before)) throw denied();
        if (!isEditable(meta, e.id, before)) throw new AppError('locked', 'This can no longer be changed', 409);
        const rec = await prepare(tx, who, e, 'update', body, before);
        const [row] = await tx.update(t).set({ ...toDb(e, rec), updatedAt: new Date() }).where(eq(t.id, before.id)).returning(); const after = out(row!);
        await audit(tx, { actorId: who.id, action: 'update', entity: e.id, recordId: before.id, before, after, requestId: req.id }); return after;
      }).catch(x => translate(e, x));
    });
    app.delete<{ Params: { id: string } }>(`${url}/:id`, async (req, reply) => {
      const who = signedIn(req);
      await db.transaction(async tx => {
        const before = await visible(tx, who, e.id, req.params.id, true); if (!allowed(meta, who, e.id, 'delete', before)) throw denied();
        if (!isEditable(meta, e.id, before)) throw new AppError('locked', 'This can no longer be deleted', 409);
        await tx.delete(t).where(eq(t.id, before.id));
        await audit(tx, { actorId: who.id, action: 'delete', entity: e.id, recordId: before.id, before, requestId: req.id });
      }).catch(x => translate(e, x));
      return reply.code(204).send();
    });
    if (w) app.post<{ Params: { id: string; step: string } }>(`${url}/:id/actions/:step`, async req => {
      const who = signedIn(req);
      return db.transaction(async tx => {
        const before = await visible(tx, who, e.id, req.params.id, true);
        const step = transitionsFor(meta, who, e.id, before).find(x => x.id === req.params.step); if (!step) throw new AppError('not_allowed', 'That step is not available', 409);
        const related = await links(tx, e, before, step.id); checkRules(meta, e.id, step.id, before, related);
        const changed = new Map<string, { entity: EntityMeta; was: Rec; now: Rec }>();
        for (const x of step.effects) {
          const f = e.fields.find(y => y.id === x.ref)!; const was = related(x.ref); if (!was) throw new AppError('missing_link', `${f.label} is missing`, 422);
          const te = entityOf(meta, f.ref!); const c = changed.get(was.id) ?? { entity: te, was, now: { ...was } };
          c.now[x.field] = effectValue(x, before, c.now, related); const bad = fieldError(te.fields.find(y => y.id === x.field)!, c.now[x.field]); if (bad) throw new AppError('rule_failed', bad, 422);
          changed.set(was.id, c);
        }
        for (const { entity, was, now } of changed.values()) {
          const tt = table(entity.id); await tx.update(tt).set({ ...toDb(entity, now), updatedAt: new Date() }).where(eq(tt.id, was.id));
          await audit(tx, { actorId: who.id, action: `${e.id}.${step.id}`, entity: entity.id, recordId: was.id, before: was, after: now, requestId: req.id });
        }
        const [row] = await tx.update(t).set({ status: step.to, updatedAt: new Date() }).where(eq(t.id, before.id)).returning(); const after = out(row!);
        await audit(tx, { actorId: who.id, action: step.id, entity: e.id, recordId: before.id, before, after, requestId: req.id }); return after;
      }).catch(x => translate(e, x));
    });
  }
}
