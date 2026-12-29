import type { AppSpec, Entity } from './schema';
import { specSchema } from './schema';
import type { AppMeta, Operand } from '../../../templates/shared/runtime';

// Names that would collide with the platform's own tables, columns or generated code.
const RESERVED_ENTITIES = new Set(['user', 'users', 'session', 'sessions', 'audit', 'auditLog', 'auth', 'directory', 'health',
  'object', 'array', 'string', 'number', 'boolean', 'date', 'map', 'set', 'promise', 'record', 'error', 'function', 'symbol', 'constructor']);
const RESERVED_FIELDS = new Set(['id', 'status', 'createdAt', 'updatedAt', 'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty']);
const TRIGGERS = ['create', 'update'];

export function semanticErrors(s: AppSpec): string[] {
  const out: string[] = [];
  const err = (m: string) => { out.push(m); };
  const dup = (what: string, ids: string[]) => {
    const seen = new Set<string>();
    for (const i of ids) { if (seen.has(i.toLowerCase())) err(`Duplicate ${what} id "${i}".`); seen.add(i.toLowerCase()); }
  };
  const roles = new Set(s.roles.map(r => r.id));
  const ents = new Map(s.entities.map(e => [e.id, e]));
  const needRole = (r: string, where: string) => { if (!roles.has(r)) err(`${where} refers to unknown role "${r}".`); };

  dup('role', s.roles.map(r => r.id)); dup('entity', s.entities.map(e => e.id));
  dup('screen', s.screens.map(x => x.id)); dup('feature', s.features.map(f => f.id));
  dup('rule', s.rules.map(r => r.id)); dup('workflow entity', s.workflows.map(w => w.entity));
  if (!s.roles.some(r => r.isAdmin)) err('At least one role must have isAdmin true, so someone can manage users.');

  for (const e of s.entities) {
    if (RESERVED_ENTITIES.has(e.id)) err(`Entity id "${e.id}" is reserved. People are built in: use fields of type "user".`);
    dup(`field in ${e.id}`, e.fields.map(f => f.id));
    for (const f of e.fields) {
      const at = `Field ${e.id}.${f.id}`;
      if (RESERVED_FIELDS.has(f.id)) err(`${at} uses a reserved name. The system adds id, status, createdAt and updatedAt itself.`);
      if (f.type === 'enum' && !f.options?.length) err(`${at} is an enum and needs options.`);
      if (f.type === 'enum' && new Set(f.options).size !== f.options?.length) err(`${at} has repeated options.`);
      if (f.type === 'ref' && !(f.ref && ents.has(f.ref))) err(`${at} must point to an existing entity.`);
      if (f.min !== undefined && f.max !== undefined && f.min > f.max) err(`${at} has min above max.`);
    }
    if (!e.fields.some(f => f.id === e.titleField)) err(`Entity ${e.id}: titleField "${e.titleField}" is not one of its fields.`);
    if (e.ownerField) {
      const f = e.fields.find(x => x.id === e.ownerField);
      if (!f || f.type !== 'user' || !f.required) err(`Entity ${e.id}: ownerField must be a required field of type "user".`);
    }
  }
  for (const loop of requiredRefLoops(s.entities)) err(`Required references form a loop (${loop}), so no record could ever be created. Make one optional.`);

  const seen = new Set<string>();
  for (const p of s.permissions) {
    needRole(p.role, 'A permission');
    const e = ents.get(p.entity);
    if (!e) { err(`A permission refers to unknown entity "${p.entity}".`); continue; }
    if (p.scope === 'own' && !e.ownerField) err(`Permission ${p.role}/${p.entity}/${p.action} is "own" but ${p.entity} has no ownerField.`);
    const k = `${p.role}/${p.entity}/${p.action}`;
    if (seen.has(k)) err(`Permission ${k} is listed twice.`);
    seen.add(k);
  }
  const scope = (r: string, e: string, a: string) => s.permissions.find(p => p.role === r && p.entity === e && p.action === a)?.scope ?? 'none';
  for (const r of roles) for (const e of ents.keys())
    for (const a of ['update', 'delete'])
      if (scope(r, e, a) !== 'none' && scope(r, e, 'read') === 'none') err(`Role ${r} can ${a} ${e} but cannot read it.`);

  const operand = (o: Operand, e: Entity, where: string, numeric = false) => {
    const f = (n: string, ent = e) => {
      const x = ent.fields.find(y => y.id === n);
      if (!x) err(`${where}: ${ent.id} has no field "${n}".`);
      return x;
    };
    if (o.kind === 'field') { const x = f(o.field); if (numeric && x && !['number', 'integer'].includes(x.type)) err(`${where}: ${x.id} is not a number.`); }
    if (o.kind === 'days') for (const n of [o.from, o.to]) { const x = f(n); if (x && !['date', 'datetime'].includes(x.type)) err(`${where}: ${n} is not a date.`); }
    if (o.kind === 'related') {
      const r = f(o.ref);
      const target = r?.type === 'ref' && r.ref ? ents.get(r.ref) : undefined;
      if (r && !target) err(`${where}: ${o.ref} is not a reference to another entity.`);
      if (target) f(o.field, target);
    }
    if (numeric && (o.kind === 'today' || (o.kind === 'value' && typeof o.value !== 'number'))) err(`${where}: needs a number.`);
  };

  for (const w of s.workflows) {
    const e = ents.get(w.entity);
    if (!e) { err(`A workflow refers to unknown entity "${w.entity}".`); continue; }
    const states = new Set(w.states.map(x => x.id));
    dup(`state in ${w.entity}`, [...states]); dup(`transition in ${w.entity}`, w.transitions.map(t => t.id));
    if (w.states.length !== states.size) err(`Workflow ${w.entity} repeats a state.`);
    for (const x of [w.initial, ...w.editableIn, ...w.transitions.flatMap(t => [t.to, ...t.from])])
      if (!states.has(x)) err(`Workflow ${w.entity} refers to unknown state "${x}".`);
    for (const t of w.transitions) {
      const at = `Transition ${w.entity}.${t.id}`;
      if (TRIGGERS.includes(t.id)) err(`${at} uses a reserved name.`);
      if (t.scope !== 'all' && !e.ownerField) err(`${at} uses scope "${t.scope}" but ${w.entity} has no ownerField.`);
      for (const r of t.roles) {
        needRole(r, at);
        const rs = scope(r, w.entity, 'read');
        if (rs === 'none') err(`${at}: role ${r} cannot read ${w.entity}, so could never use it.`);
        if (rs === 'own' && t.scope === 'notOwn') err(`${at}: role ${r} only sees its own records, so could never use it.`);
      }
      for (const x of t.effects) {
        const rf = e.fields.find(f => f.id === x.ref);
        const target = rf?.type === 'ref' && rf.ref ? ents.get(rf.ref) : undefined;
        if (!target) { err(`${at}: effect ref "${x.ref}" is not a reference field.`); continue; }
        const tf = target.fields.find(f => f.id === x.field);
        if (!tf || !['number', 'integer'].includes(tf.type)) err(`${at}: effect field ${target.id}.${x.field} must be a number.`);
        operand(x.by, e, at, true);
      }
    }
    const reach = new Set([w.initial]);
    for (let grew = true; grew;) { grew = false; for (const t of w.transitions) if (t.from.some(f => reach.has(f)) && !reach.has(t.to)) { reach.add(t.to); grew = true; } }
    for (const x of states) if (!reach.has(x)) err(`Workflow ${w.entity}: state "${x}" can never be reached.`);
  }

  for (const r of s.rules) {
    const e = ents.get(r.entity);
    if (!e) { err(`Rule ${r.id} refers to unknown entity "${r.entity}".`); continue; }
    const triggers = [...TRIGGERS, ...(s.workflows.find(w => w.entity === r.entity)?.transitions.map(t => t.id) ?? [])];
    for (const t of r.on) if (!triggers.includes(t)) err(`Rule ${r.id}: unknown trigger "${t}". Use one of: ${triggers.join(', ')}.`);
    operand(r.left, e, `Rule ${r.id}`); operand(r.right, e, `Rule ${r.id}`);
  }

  for (const x of s.screens) {
    const at = `Screen ${x.id}`;
    for (const r of x.roles) needRole(r, at);
    if (['list', 'detail', 'form'].includes(x.type) && !x.entity) err(`${at} (${x.type}) needs an entity.`);
    if (x.entity && !ents.has(x.entity)) { err(`${at} refers to unknown entity "${x.entity}".`); continue; }
    if (x.entity) for (const r of x.roles) {
      const a = x.type === 'form' ? 'create' : 'read';
      if (scope(r, x.entity, a) === 'none') err(`${at}: role ${r} has no permission to ${a} ${x.entity}.`);
    }
    if (x.type === 'detail') for (const r of x.roles)
      if (!s.screens.some(l => l.type === 'list' && l.entity === x.entity && l.roles.includes(r))) err(`${at}: role ${r} has no list screen for ${x.entity} to open it from.`);
  }
  for (const r of roles) if (!s.screens.some(x => x.roles.includes(r) && x.type !== 'detail')) err(`Role ${r} has no screen to land on.`);
  return [...new Set(out)];
}

function requiredRefLoops(entities: Entity[]): string[] {
  const edges = new Map(entities.map(e => [e.id, e.fields.filter(f => f.type === 'ref' && f.required && f.ref).map(f => f.ref!)]));
  const done = new Set<string>(); const found: string[] = [];
  const walk = (n: string, path: string[]) => {
    if (path.includes(n)) { found.push([...path.slice(path.indexOf(n)), n].join(' > ')); return; }
    if (done.has(n)) return;
    for (const m of edges.get(n) ?? []) walk(m, [...path, n]);
    done.add(n);
  };
  for (const e of edges.keys()) walk(e, []);
  return found;
}

export type SpecResult = { ok: true; spec: AppSpec } | { ok: false; errors: string[] };
export function parseSpec(input: unknown): SpecResult {
  const r = specSchema.safeParse(input);
  if (!r.success) return { ok: false, errors: r.error.issues.map(i => `${i.path.join('.') || 'spec'}: ${i.message}`) };
  const errors = semanticErrors(r.data);
  return errors.length ? { ok: false, errors } : { ok: true, spec: r.data };
}

/** The part of the spec that running apps need. */
export const toMeta = (s: AppSpec): AppMeta => ({
  name: s.name, summary: s.summary,
  roles: s.roles.map(({ id, name, isAdmin }) => ({ id, name, isAdmin })),
  entities: s.entities, permissions: s.permissions, workflows: s.workflows, rules: s.rules, screens: s.screens,
});
