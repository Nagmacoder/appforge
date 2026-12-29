// Prototype data client. Keeps everything in memory, and applies the same permissions,
// workflows and rules as the enterprise API. Data resets when the page reloads.
import { meta } from '../generated/meta';
import { seed, users } from '../generated/seed';
import { dataChanged, type DataClient } from './data';
import { AppError, allowed, checkRules, effectValue, entityOf, fieldError, inputFields, isEditable, scopeFor, transitionsFor, validate, workflowOf, type Actor, type EntityMeta, type Rec } from './runtime';

const db: Record<string, Rec[]> = structuredClone(seed) as unknown as Record<string, Rec[]>;
let actor: Actor = users[0]!;
export const setActor = (a: Actor) => { actor = a; dataChanged(); };

const denied = () => new AppError('forbidden', 'You do not have permission to do that', 403);
const find = (entity: string, id: unknown) => db[entity]?.find(r => r.id === id);
const visible = (entity: string, id: unknown) => {
  const r = find(entity, id);
  if (!r || !allowed(meta, actor, entity, 'read', r)) throw new AppError('not_found', `${entityOf(meta, entity).name} not found`, 404);
  return r;
};
const related = (e: EntityMeta, rec: Record<string, unknown>) => (ref: string) => {
  const f = e.fields.find(x => x.id === ref);
  return f?.ref ? find(f.ref, rec[ref]) : null;
};

function check(e: EntityMeta, trigger: 'create' | 'update', input: Record<string, unknown>, before?: Rec): Record<string, unknown> {
  const allowedIds = new Set(inputFields(meta, actor.role, e.id, trigger).map(f => f.id));
  const rec: Record<string, unknown> = { ...before };
  for (const f of e.fields) if (allowedIds.has(f.id) && f.id in input) rec[f.id] = input[f.id] === '' ? null : input[f.id];
  if (!before && e.ownerField && scopeFor(meta, actor.role, e.id, 'create') === 'own') rec[e.ownerField] = actor.id;
  for (const f of e.fields) rec[f.id] ??= f.type === 'boolean' ? false : null;
  const bad = validate(e, rec);
  for (const f of e.fields) {
    if (bad[f.id] || rec[f.id] === null || (before && before[f.id] === rec[f.id])) continue;
    const v = rec[f.id];
    if (f.type === 'user' && !users.some(u => u.id === v)) bad[f.id] = `${f.label} is not a known person`;
    if (f.type === 'ref') { const r = find(f.ref!, v); if (!r || !allowed(meta, actor, f.ref!, 'read', r)) bad[f.id] = `${f.label} was not found`; }
    if (f.unique && db[e.id]!.some(r => r.id !== before?.id && r[f.id] === v)) bad[f.id] = `${f.label} is already used`;
  }
  if (Object.keys(bad).length) throw new AppError('invalid', 'Check the highlighted fields', 400, bad);
  checkRules(meta, e.id, trigger, rec, related(e, rec));
  return rec;
}

const ops = {
  async list(entity: string) {
    if (scopeFor(meta, actor.role, entity, 'read') === 'none') throw denied();
    return structuredClone(db[entity]!.filter(r => allowed(meta, actor, entity, 'read', r)));
  },
  async get(entity: string, id: string) { return structuredClone(visible(entity, id)); },
  async create(entity: string, input: Record<string, unknown>) {
    if (scopeFor(meta, actor.role, entity, 'create') === 'none') throw denied();
    const rec = check(entityOf(meta, entity), 'create', input); const now = new Date().toISOString(); const w = workflowOf(meta, entity);
    const out = { ...rec, id: `${entity}-${crypto.getRandomValues(new Uint32Array(2)).join('')}`, ...(w && { status: w.initial }), createdAt: now, updatedAt: now } as Rec;
    db[entity]!.unshift(out); dataChanged(); return structuredClone(out);
  },
  async update(entity: string, id: string, input: Record<string, unknown>) {
    const r = visible(entity, id); if (!allowed(meta, actor, entity, 'update', r)) throw denied();
    if (!isEditable(meta, entity, r)) throw new AppError('locked', 'This can no longer be changed', 409);
    Object.assign(r, check(entityOf(meta, entity), 'update', input, r), { updatedAt: new Date().toISOString() });
    dataChanged(); return structuredClone(r);
  },
  async remove(entity: string, id: string) {
    const r = visible(entity, id); if (!allowed(meta, actor, entity, 'delete', r)) throw denied();
    if (!isEditable(meta, entity, r)) throw new AppError('locked', 'This can no longer be deleted', 409);
    for (const o of meta.entities) for (const f of o.fields) if (f.ref === entity && db[o.id]!.some(x => x[f.id] === id)) throw new AppError('in_use', `Still used by ${o.plural.toLowerCase()}`, 409);
    db[entity] = db[entity]!.filter(x => x.id !== id); dataChanged();
  },
  async action(entity: string, id: string, transition: string) {
    const r = visible(entity, id); const e = entityOf(meta, entity); const t = transitionsFor(meta, actor, entity, r).find(x => x.id === transition);
    if (!t) throw new AppError('not_allowed', 'That step is not available', 409);
    checkRules(meta, entity, t.id, r, related(e, r));
    // Work out every effect first, so a failure leaves nothing half done.
    const next = new Map<Rec, Rec>();
    for (const x of t.effects) {
      const f = e.fields.find(y => y.id === x.ref)!; const target = find(f.ref!, r[x.ref]);
      if (!target) throw new AppError('missing_link', `${f.label} is missing`, 422);
      const draft = next.get(target) ?? { ...target }; draft[x.field] = effectValue(x, r, draft, related(e, r));
      const tf = entityOf(meta, f.ref!).fields.find(y => y.id === x.field)!; const bad = fieldError(tf, draft[x.field]);
      if (bad) throw new AppError('rule_failed', bad, 422);
      next.set(target, draft);
    }
    const now = new Date().toISOString();
    for (const [a, b] of next) Object.assign(a, b, { updatedAt: now });
    Object.assign(r, { status: t.to, updatedAt: now }); dataChanged(); return structuredClone(r);
  },
  async users() { return users.map(u => ({ ...u })); },
};
export const client = ops as unknown as DataClient;
// Lets the builder's automatic checks exercise the app. Prototype only.
// Errors are collected here because browsers do not reliably report them from inside a sandboxed frame.
const errors: string[] = [];
const note = (e: unknown) => { if (errors.length < 20) errors.push(String(e instanceof Error ? `${e.name}: ${e.message}` : e).slice(0, 500)); };
addEventListener('error', e => note(e.error ?? e.message)); addEventListener('unhandledrejection', e => note(e.reason));
const log = console.error; console.error = (...a: unknown[]) => { note(a.find(x => x instanceof Error) ?? a.join(' ')); log(...a); };
(globalThis as Record<string, unknown>).__prototype = { client: ops, meta, users, setActor, errors, reset: () => { for (const k of Object.keys(db)) db[k] = structuredClone((seed as unknown as Record<string, Rec[]>)[k]!); dataChanged(); } };
