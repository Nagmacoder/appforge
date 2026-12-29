import type { AppSpec } from './schema';

export interface Change { kind: 'added' | 'removed' | 'changed'; area: string; label: string; detail?: string }
export interface SpecDiff { changes: Change[]; destructive: Change[]; screens: string[]; entities: string[] }

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function diffSpecs(a: AppSpec, b: AppSpec): SpecDiff {
  const changes: Change[] = []; const screens = new Set<string>(); const entities = new Set<string>();
  const list = <T extends { id: string }>(area: string, x: T[], y: T[], label: (t: T) => string, on?: (id: string) => void) => {
    for (const n of y) {
      const o = x.find(i => i.id === n.id);
      if (!o) { changes.push({ kind: 'added', area, label: label(n) }); on?.(n.id); }
      else if (!same(o, n)) {
        const keys = Object.keys({ ...o, ...n }).filter(k => !same((o as any)[k], (n as any)[k]));
        if (area !== 'Data' || keys.some(k => k !== 'fields')) changes.push({ kind: 'changed', area, label: label(n), detail: keys.filter(k => area !== 'Data' || k !== 'fields').join(', ') });
        on?.(n.id);
      }
    }
    for (const o of x) if (!y.some(i => i.id === o.id)) { changes.push({ kind: 'removed', area, label: label(o) }); on?.(o.id); }
  };
  if (a.name !== b.name) changes.push({ kind: 'changed', area: 'App', label: 'Name', detail: b.name });
  if (a.summary !== b.summary) changes.push({ kind: 'changed', area: 'App', label: 'Summary' });
  list('Roles', a.roles, b.roles, r => r.name);
  list('Data', a.entities, b.entities, e => e.name, i => entities.add(i));
  for (const e of b.entities) {
    const o = a.entities.find(x => x.id === e.id);
    if (o) list('Fields', o.fields, e.fields, f => `${e.name}: ${f.label}`);
  }
  list('Screens', a.screens, b.screens, s => s.name, i => screens.add(i));
  list('Features', a.features, b.features, f => f.description);
  list('Rules', a.rules, b.rules, r => r.message);
  const wf = (s: AppSpec) => s.workflows.map(w => ({ ...w, id: w.entity }));
  list('Workflows', wf(a), wf(b), w => `${b.entities.concat(a.entities).find(e => e.id === w.entity)?.name ?? w.entity} steps`, i => entities.add(i));
  const key = (p: AppSpec['permissions'][number]) => `${p.role}/${p.entity}/${p.action}`;
  const pa = new Map(a.permissions.map(p => [key(p), p.scope])), pb = new Map(b.permissions.map(p => [key(p), p.scope]));
  for (const k of new Set([...pa.keys(), ...pb.keys()])) {
    const x = pa.get(k) ?? 'none', y = pb.get(k) ?? 'none';
    if (x !== y) changes.push({ kind: 'changed', area: 'Permissions', label: k.split('/').join(', '), detail: `${x} to ${y}` });
  }
  for (const [area, x, y] of [['Assumptions', a.assumptions, b.assumptions], ['Not included', a.outOfScope, b.outOfScope]] as const) {
    for (const t of y) if (!x.includes(t)) changes.push({ kind: 'added', area, label: t });
    for (const t of x) if (!y.includes(t)) changes.push({ kind: 'removed', area, label: t });
  }
  return { changes, destructive: changes.filter(c => c.kind === 'removed' && ['Roles', 'Data', 'Fields', 'Screens'].includes(c.area)), screens: [...screens], entities: [...entities] };
}
