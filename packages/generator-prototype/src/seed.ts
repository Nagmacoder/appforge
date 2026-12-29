import type { AppSpec, Entity, Field } from '@appforge/spec';
import { toMeta } from '@appforge/spec';
import { checkRules, operandValue, rulePasses, validate } from '../../../templates/shared/runtime';

export interface SeedUser { id: string; name: string; email: string; role: string }
type Rec = Record<string, unknown> & { id: string };
export type SeedHints = Record<string, Record<string, unknown>[]>;

const PEOPLE = ['Asha Menon', 'Daniel Okoro', 'Mei Tanaka', 'Rohan Gupta', 'Clara Jensen', 'Omar Haddad', 'Priya Nair', 'Lucas Moreau', 'Zanele Dube', 'Ivan Petrov', 'Sofia Reyes', 'Tom Whitaker', 'Leila Karimi', 'Noah Fischer', 'Ananya Rao', 'Grace Lin', 'Mateo Silva', 'Hana Suzuki'];
const COUNT = 8;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

export function seedUsers(s: AppSpec): SeedUser[] {
  let i = 0;
  return s.roles.flatMap(r => Array.from({ length: r.isAdmin ? 1 : 3 }, () => {
    const name = PEOPLE[i % PEOPLE.length]!; i++;
    return { id: `user-${i}`, name, email: `${name.toLowerCase().replace(' ', '.')}@example.com`, role: r.id };
  }));
}

function sample(e: Entity, f: Field, i: number, dates: number): unknown {
  const lo = f.min ?? 1, hi = f.max ?? Math.max(lo + 40, 40);
  switch (f.type) {
    case 'number': case 'integer': return Math.round(lo + ((hi - lo) * ((i * 3) % COUNT + 1)) / (COUNT + 1));
    case 'boolean': return i % 4 === 3;
    case 'date': return day(i * 4 - 12 + dates * 3).slice(0, 10);
    case 'datetime': return day(i * 2 - 6 + dates);
    case 'enum': return f.options![i % f.options!.length];
    case 'email': return `contact${i + 1}@example.com`;
    case 'url': return `https://example.com/${e.id}/${i + 1}`;
    case 'longtext': return i % 3 === 2 && !f.required ? null : `Example ${f.label.toLowerCase()} for ${e.name.toLowerCase()} ${i + 1}.`;
    default:
      if (/phone|mobile/i.test(f.id)) return `+1 555 010${i}`;
      if (/(^n|N)ame$/.test(f.id) && /person|contact|patient|customer|client|employee|student|member/i.test(e.id + f.id)) return PEOPLE[(i + 5) % PEOPLE.length];
      return f.unique || f.id === e.titleField ? `${e.name} ${i + 1}` : `${f.label} ${i + 1}`;
  }
}

/** Example records that obey the spec's own types, uniqueness, ownership and rules. */
export function seedData(s: AppSpec, hints: SeedHints = {}): Record<string, Rec[]> {
  const meta = toMeta(s), users = seedUsers(s); const db: Record<string, Rec[]> = {};
  const build = (e: Entity, i: number, hint?: Record<string, unknown>): Rec => {
    const w = s.workflows.find(x => x.entity === e.id); let dates = 0;
    const r: Rec = { id: `${e.id}-${i + 1}` };
    for (const f of e.fields) {
      if (f.type === 'user') {
        // Owners are the people who work with their own records, such as an employee with a balance an administrator set.
        const owns = users.filter(u => s.permissions.some(p => p.role === u.role && p.scope === 'own' && p.action === 'create' && s.entities.some(x => x.id === p.entity && x.ownerField && x.fields.some(y => y.ref === e.id)))
          || s.permissions.some(p => p.role === u.role && p.entity === e.id && p.scope === 'own'));
        const pool = f.id === e.ownerField && owns.length ? owns : users;
        r[f.id] = pool[i % pool.length]!.id;
      } else if (f.type === 'ref') r[f.id] = null;
      else {
        r[f.id] = sample(e, f, i, dates); if (f.type === 'date' || f.type === 'datetime') dates++;
        const h = hint?.[f.id];
        if (h !== undefined && h !== null && !validate({ ...e, fields: [f] }, { [f.id]: h })[f.id]) r[f.id] = h;
      }
    }
    if (w) r.status = w.states[i % w.states.length]!.id;
    r.createdAt = r.updatedAt = day(i - COUNT);
    return r;
  };
  for (const e of s.entities) db[e.id] = Array.from({ length: COUNT }, (_, i) => build(e, i, hints[e.id]?.[i % (hints[e.id]?.length || 1)]));

  for (const e of s.entities) for (const f of e.fields) if (f.unique && f.type !== 'ref')
    db[e.id] = db[e.id]!.filter((r, i, all) => r[f.id] === null || all.findIndex(x => x[f.id] === r[f.id]) === i);

  // Link records once they all exist, preferring a target with the same owner.
  for (const e of s.entities) db[e.id]!.forEach((r, i) => {
    for (const f of e.fields) if (f.type === 'ref') {
      const pool = db[f.ref!]!.filter(t => t !== r); const target = s.entities.find(x => x.id === f.ref)!;
      const mine = e.ownerField && target.ownerField ? pool.filter(t => t[target.ownerField!] === r[e.ownerField!]) : [];
      if (f.ref === e.id && i < 2) continue; // leave some roots in a tree
      const from = mine.length ? mine : pool; r[f.id] = from[i % from.length]?.id ?? null;
    }
  });
  // Keep only records that satisfy uniqueness and rules, falling back to plain values once.
  for (const e of s.entities) {
    const related = (r: Record<string, unknown>) => (ref: string) => { const f = e.fields.find(x => x.id === ref); return db[f?.ref ?? '']?.find(x => x.id === r[ref]); };
    const seen = new Map<string, Set<unknown>>(); const kept: Rec[] = [];
    db[e.id]!.forEach((r, i) => {
      const plain = build(e, i);
      for (const f of e.fields) if (f.type === 'ref') plain[f.id] = r[f.id];
      // If a rule fails, try moving the value it compares to the edge of what the rule allows, then try other links.
      const nudge = (c: Rec): Rec => {
        const n = { ...c };
        for (const rule of s.rules) if (rule.entity === e.id && rule.left.kind === 'field' && !rulePasses(rule, n, related(n))) {
          const v = operandValue(rule.right, n, related(n)); const step = rule.op === 'lt' ? -1 : rule.op === 'gt' ? 1 : 0;
          n[rule.left.field] = typeof v === 'number' ? v + step : typeof v === 'string' && step && /^\d{4}-/.test(v) ? new Date(Date.parse(v) + step * 86_400_000).toISOString().slice(0, v.length) : v;
        }
        return n;
      };
      const relinked = e.fields.filter(f => f.type === 'ref').flatMap(f => db[f.ref!]!.map(t => ({ ...r, [f.id]: t.id }) as Rec));
      const good = [r, plain, nudge(r), nudge(plain), ...relinked, ...relinked.map(nudge)].find(c => {
        if (e.fields.some(f => f.unique && c[f.id] !== null && seen.get(f.id)?.has(c[f.id]))) return false;
        if (Object.keys(validate(e, c)).length) return false;
        try { checkRules(meta, e.id, 'create', c, related(c)); return true; } catch { return false; }
      });
      if (!good) return;
      kept.push(good); for (const f of e.fields) if (f.unique) (seen.get(f.id) ?? seen.set(f.id, new Set()).get(f.id)!).add(good[f.id]);
    });
    db[e.id] = kept;
  }
  // Drop links to records that were removed.
  for (const e of s.entities) for (const f of e.fields) if (f.type === 'ref')
    db[e.id] = db[e.id]!.filter(r => { if (r[f.id] === null || db[f.ref!]!.some(t => t.id === r[f.id])) return true; r[f.id] = null; return !f.required; });
  return db;
}
