// Shared by the prototype, the enterprise web app and the enterprise API.
// Permissions, workflows and business rules are data. This file is the only interpreter.

export type FieldType =
  | 'text' | 'longtext' | 'number' | 'integer' | 'boolean' | 'date' | 'datetime'
  | 'email' | 'url' | 'enum' | 'ref' | 'user';

export interface FieldMeta {
  id: string; label: string; type: FieldType; required: boolean; unique: boolean;
  options?: string[]; ref?: string; min?: number; max?: number;
}
export interface EntityMeta {
  id: string; name: string; plural: string; fields: FieldMeta[]; ownerField?: string; titleField: string;
}
export interface RoleMeta { id: string; name: string; isAdmin: boolean }
export type Scope = 'all' | 'own' | 'none';
export type CrudAction = 'read' | 'create' | 'update' | 'delete';
export interface PermissionMeta { role: string; entity: string; action: CrudAction; scope: Scope }

export type Operand =
  | { kind: 'value'; value: string | number | boolean | null }
  | { kind: 'field'; field: string }
  | { kind: 'related'; ref: string; field: string }
  | { kind: 'days'; from: string; to: string }
  | { kind: 'today' };
export type CompareOp = 'lt' | 'lte' | 'gt' | 'gte' | 'eq' | 'neq';

export interface EffectMeta { ref: string; field: string; op: 'add' | 'subtract'; by: Operand }
export interface TransitionMeta {
  id: string; label: string; from: string[]; to: string; roles: string[];
  scope: 'all' | 'own' | 'notOwn'; effects: EffectMeta[];
}
export interface WorkflowMeta {
  entity: string; states: { id: string; label: string }[]; initial: string;
  editableIn: string[]; transitions: TransitionMeta[];
}
export interface RuleMeta {
  id: string; entity: string; on: string[]; left: Operand; op: CompareOp; right: Operand; message: string;
}
export interface ScreenMeta {
  id: string; name: string; purpose: string; type: 'list' | 'detail' | 'form' | 'dashboard' | 'custom';
  entity?: string; roles: string[];
}
export interface AppMeta {
  name: string; summary: string; roles: RoleMeta[]; entities: EntityMeta[]; permissions: PermissionMeta[];
  workflows: WorkflowMeta[]; rules: RuleMeta[]; screens: ScreenMeta[];
}

export interface Actor { id: string; role: string }
export type Rec = Record<string, unknown> & { id: string };

export class AppError extends Error {
  constructor(public code: string, message: string, public status = 400, public fields?: Record<string, string>) {
    super(message);
  }
}

export const entityOf = (m: AppMeta, id: string): EntityMeta => {
  const e = m.entities.find(x => x.id === id);
  if (!e) throw new AppError('not_found', `Unknown record type: ${id}`, 404);
  return e;
};
export const workflowOf = (m: AppMeta, id: string) => m.workflows.find(w => w.entity === id);

/** Anything not granted is denied. */
export const scopeFor = (m: AppMeta, role: string, entity: string, action: CrudAction): Scope =>
  m.permissions.find(p => p.role === role && p.entity === entity && p.action === action)?.scope ?? 'none';

export const isOwner = (e: EntityMeta, rec: Rec, who: Actor) => !!e.ownerField && rec[e.ownerField] === who.id;

export function allowed(m: AppMeta, who: Actor, entity: string, action: CrudAction, rec?: Rec): boolean {
  const s = scopeFor(m, who.role, entity, action);
  if (s === 'none') return false;
  return s === 'all' || !rec || isOwner(entityOf(m, entity), rec, who);
}

export function isEditable(m: AppMeta, entity: string, rec: Rec): boolean {
  const w = workflowOf(m, entity);
  return !w || w.editableIn.includes(String(rec.status));
}

export function transitionsFor(m: AppMeta, who: Actor, entity: string, rec: Rec): TransitionMeta[] {
  const w = workflowOf(m, entity);
  if (!w || !allowed(m, who, entity, 'read', rec)) return [];
  const own = isOwner(entityOf(m, entity), rec, who);
  return w.transitions.filter(t => t.from.includes(String(rec.status)) && t.roles.includes(who.role)
    && (t.scope === 'all' || (t.scope === 'own' ? own : !own)));
}

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Calendar days, counting both ends. Null when either date is missing. */
export function daysInclusive(from: unknown, to: unknown): number | null {
  if (!from || !to) return null;
  const t = (v: unknown) => Date.parse(String(v).slice(0, 10) + 'T00:00:00Z');
  const n = (t(to) - t(from)) / 86_400_000;
  return Number.isFinite(n) ? n + 1 : null;
}

export type Related = (ref: string) => Record<string, unknown> | null | undefined;

export function operandValue(o: Operand, rec: Record<string, unknown>, related: Related): unknown {
  switch (o.kind) {
    case 'value': return o.value;
    case 'field': return rec[o.field] ?? null;
    case 'related': return related(o.ref)?.[o.field] ?? null;
    case 'days': return daysInclusive(rec[o.from], rec[o.to]);
    case 'today': return todayISO();
  }
}

/** Passes when an operand is empty: `required` handles missing values, rules handle wrong ones. */
export function rulePasses(r: RuleMeta, rec: Record<string, unknown>, related: Related): boolean {
  const a = operandValue(r.left, rec, related), b = operandValue(r.right, rec, related);
  if (r.op === 'eq') return a === b;
  if (r.op === 'neq') return a !== b;
  if (a === null || b === null || a === '' || b === '') return true;
  const [x, y] = typeof a === 'number' || typeof b === 'number' ? [Number(a), Number(b)] : [String(a), String(b)];
  return r.op === 'lt' ? x < y : r.op === 'lte' ? x <= y : r.op === 'gt' ? x > y : x >= y;
}

export function checkRules(m: AppMeta, entity: string, trigger: string, rec: Record<string, unknown>, related: Related) {
  const bad = m.rules.find(r => r.entity === entity && r.on.includes(trigger) && !rulePasses(r, rec, related));
  if (bad) throw new AppError('rule_failed', bad.message, 422);
}

export function effectValue(e: EffectMeta, rec: Record<string, unknown>, target: Record<string, unknown>, related: Related): number {
  const by = Number(operandValue(e.by, rec, related) ?? 0), now = Number(target[e.field] ?? 0);
  return e.op === 'add' ? now + by : now - by;
}

const dateRe = /^\d{4}-\d{2}-\d{2}$/;
const realDate = (v: string) => dateRe.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v + 'T00:00:00Z').toISOString().startsWith(v);

export function fieldError(f: FieldMeta, v: unknown): string | null {
  if (v === undefined || v === null || v === '') return f.required ? `${f.label} is required` : null;
  switch (f.type) {
    case 'number': case 'integer':
      if (typeof v !== 'number' || !Number.isFinite(v)) return `${f.label} must be a number`;
      if (f.type === 'integer' && !Number.isInteger(v)) return `${f.label} must be a whole number`;
      if (f.min !== undefined && v < f.min) return `${f.label} must be at least ${f.min}`;
      if (f.max !== undefined && v > f.max) return `${f.label} must be at most ${f.max}`;
      return null;
    case 'boolean': return typeof v === 'boolean' ? null : `${f.label} must be yes or no`;
    case 'enum': return f.options?.includes(String(v)) ? null : `${f.label} must be one of the listed options`;
    case 'date': return realDate(String(v)) ? null : `${f.label} must be a valid date`;
    case 'datetime': return Number.isNaN(Date.parse(String(v))) ? `${f.label} must be a valid date and time` : null;
    case 'email': return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v)) ? null : `${f.label} must be a valid email address`;
    case 'url': return /^https?:\/\/\S+$/.test(String(v)) ? null : `${f.label} must start with http:// or https://`;
    default:
      if (typeof v !== 'string') return `${f.label} must be text`;
      return v.length > (f.type === 'longtext' ? 10_000 : 500) ? `${f.label} is too long` : null;
  }
}

export function validate(e: EntityMeta, data: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of e.fields) { const x = fieldError(f, data[f.id]); if (x) out[f.id] = x; }
  return out;
}

/** Fields a person can type into. Owner is set by the system when they may only create their own. */
export const inputFields = (m: AppMeta, role: string, entity: string, action: 'create' | 'update') => {
  const e = entityOf(m, entity);
  return e.fields.filter(f => !(f.id === e.ownerField && scopeFor(m, role, entity, action) !== 'all'));
};
