import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { meta } from '../src/generated/meta.js';
import { isOwner, scopeFor, type CrudAction } from '../src/runtime.js';
import { start, type Client, type Harness } from './helpers.js';

let h: Harness; const as: Record<string, Client> = {}; let other = '';
beforeAll(async () => { h = await start(); for (const r of meta.roles) as[r.id] = await h.signIn(r.id); other = (await h.addUser(meta.roles[0]!.id)).id; }); afterAll(() => h.stop());

// Passing the permission check may still end in a business rule (422), a locked state (409), or a link this role cannot see (400).
const throughTheGate = (r: { status: number; body: any }) => r.status < 300 || r.status === 422 || (r.status === 409 && ['locked', 'in_use'].includes(r.body.error.code)) || (r.status === 400 && Object.values(r.body.error.fields ?? {}).every(x => /was not found|already used/.test(String(x))));

describe.each(meta.roles.map(r => r.id))('role %s', role => {
  describe.each(meta.entities)('$id', e => {
    it.each(['read', 'create', 'update', 'delete'] as CrudAction[])('%s', async action => {
      const c = as[role]!, url = `/api/${e.id}`; const scope = scopeFor(meta, role, e.id, action), canRead = scopeFor(meta, role, e.id, 'read');
      if (action === 'create') {
        const v = await h.values(e, c.id); const r = await c.send('POST', url, v);
        if (scope === 'none') return expect(r.status).toBe(403);
        expect(throughTheGate(r), JSON.stringify(r.body)).toBe(true);
        if (scope === 'own' && e.ownerField) { const x = await c.send('POST', url, { ...await h.values(e, c.id), [e.ownerField]: other }); if (x.status === 201) expect(x.body[e.ownerField]).toBe(c.id); }
        return;
      }
      const mine = await h.insert(e.id, c.id), theirs = await h.insert(e.id, other);
      const act = (id: string) => (action === 'read' ? c.send('GET', `${url}/${id}`) : action === 'update' ? c.send('PATCH', `${url}/${id}`, {}) : c.send('DELETE', `${url}/${id}`));
      const visibleTo = (own: boolean) => canRead === 'all' || (canRead === 'own' && own);
      for (const [id, own] of [[mine, !!e.ownerField && isOwner(e, (await as[meta.roles.find(r => scopeFor(meta, r.id, e.id, 'read') === 'all')?.id ?? role]!.send('GET', `${url}/${mine}`)).body ?? { id: '' }, c)], [theirs, false]] as const) {
        const r = await act(id);
        if (!visibleTo(own)) expect(r.status).toBe(404);
        else if (scope === 'none' || (scope === 'own' && !own)) expect(r.status).toBe(403);
        else expect(throughTheGate(r), JSON.stringify(r.body)).toBe(true);
      }
      if (action === 'read') { const l = await c.send('GET', url); if (scope === 'none') expect(l.status).toBe(403); else { expect(l.status).toBe(200); if (scope === 'own') expect(l.body.every((x: any) => x[e.ownerField!] === c.id)).toBe(true); } }
    });
  });
});

describe.each(meta.workflows)('$entity workflow', w => {
  it.each(w.transitions.flatMap(t => meta.roles.map(r => ({ step: t.id, role: r.id, t }))))('$step as $role', async ({ t, role }) => {
    const c = as[role]!, e = meta.entities.find(x => x.id === w.entity)!; const read = scopeFor(meta, role, e.id, 'read');
    for (const own of [true, false]) for (const from of [t.from[0]!, w.states.find(s => !t.from.includes(s.id))?.id]) {
      if (!from) continue; const id = await h.insert(e.id, own ? c.id : other, from); const r = await c.send('POST', `/api/${e.id}/${id}/actions/${t.id}`);
      const mine = own && !!e.ownerField; const see = read === 'all' || (read === 'own' && mine); const may = t.roles.includes(role) && t.from.includes(from) && (t.scope === 'all' || (t.scope === 'own' ? mine : !mine));
      if (!see) expect(r.status).toBe(404); else if (!may) expect(r.body.error.code).toBe('not_allowed'); else { expect([200, 422], JSON.stringify(r.body)).toContain(r.status); if (r.status === 200) expect(r.body.status).toBe(t.to); }
    }
  });
  it('cannot be skipped by setting the status directly', async () => {
    const role = meta.roles.find(r => scopeFor(meta, r.id, w.entity, 'update') !== 'none' && scopeFor(meta, r.id, w.entity, 'read') !== 'none'); if (!role) return;
    const id = await h.insert(w.entity, as[role.id]!.id); const r = await as[role.id]!.send('PATCH', `/api/${w.entity}/${id}`, { status: w.states.at(-1)!.id }); expect(r.status).toBe(400);
  });
});
