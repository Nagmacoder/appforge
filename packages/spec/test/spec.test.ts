import { describe, expect, it } from 'vitest';
import { balanceSpec, leaveSpec } from '../../../fixtures/leave';
import { awkward, inventory, projects } from '../../../fixtures/more';
import { checkRules, daysInclusive, scopeFor, transitionsFor } from '../../../templates/shared/runtime';
import { diffSpecs, parseSpec, toMeta, type AppSpec } from '../src/index';

const errors = (f: (s: AppSpec) => void, base = balanceSpec) => { const s = structuredClone(base); f(s); const r = parseSpec(s); return r.ok ? [] : r.errors; };
describe('spec checks', () => {
  it('accepts every example', () => { for (const s of [leaveSpec, balanceSpec, inventory, projects, awkward]) expect(parseSpec(s)).toMatchObject({ ok: true }); });
  it.each<[string, (s: AppSpec) => void, RegExp]>([
    ['no administrator', s => { s.roles.forEach(r => { r.isAdmin = false; }); }, /isAdmin/],
    ['a user entity', s => { s.entities[0]!.id = 'user'; }, /reserved/],
    ['a reserved field', s => { s.entities[0]!.fields[1]!.id = 'status'; }, /reserved name/],
    ['a link to nothing', s => { s.entities[1]!.fields[1]!.ref = 'ghost'; }, /existing entity/],
    ['own without an owner', s => { delete s.entities[0]!.ownerField; }, /no ownerField/],
    ['a dead state', s => { s.workflows[0]!.states.push({ id: 'lost', label: 'Lost' }); }, /never be reached/],
    ['a rule on a missing field', s => { s.rules[1]!.right = { kind: 'related', ref: 'balance', field: 'nope' }; }, /no field "nope"/],
    ['an unknown trigger', s => { s.rules[0]!.on = ['explode']; }, /unknown trigger/],
    ['a screen without permission', s => { s.permissions = s.permissions.filter(p => !(p.role === 'employee' && p.entity === 'leaveBalance')); }, /no permission to read/],
    ['a detail nobody can reach', s => { s.screens = s.screens.filter(x => x.id !== 'requests'); }, /no list screen/],
    ['a required loop', s => { s.entities[0]!.fields.push({ id: 'last', label: 'Last', type: 'ref', ref: 'leaveRequest', required: true, unique: false }); }, /form a loop/],
    ['a step its role cannot use', s => { s.workflows[0]!.transitions[0]!.roles = ['employee']; }, /could never use it/],
    ['an effect on text', s => { s.workflows[0]!.transitions[0]!.effects[0]!.field = 'person'; }, /must be a number/],
  ])('refuses %s', (_n, f, re) => { expect(errors(f).join('\n')).toMatch(re); });
  it('describes a wrong shape instead of throwing', () => { for (const x of [null, 1, {}, { entities: 'x' }]) expect(parseSpec(x).ok).toBe(false); });
});
describe('differences', () => {
  it('finds nothing between equal specs', () => { expect(diffSpecs(leaveSpec, structuredClone(leaveSpec)).changes).toEqual([]); });
  it('marks removals as destructive, but not additions', () => { expect(diffSpecs(leaveSpec, balanceSpec).destructive).toEqual([]); expect(diffSpecs(balanceSpec, leaveSpec).destructive.map(c => c.area).sort()).toEqual(['Data', 'Fields', 'Screens']); });
});
describe('shared rules', () => {
  const m = toMeta(balanceSpec); const rec = { id: '1', employee: 'u1', status: 'submitted', balance: 'b', startDate: '2027-01-01', endDate: '2027-01-05' };
  it('denies anything not granted', () => { expect(scopeFor(m, 'employee', 'leaveBalance', 'update')).toBe('none'); expect(scopeFor(m, 'stranger', 'leaveBalance', 'read')).toBe('none'); });
  it('stops people approving their own requests', () => { expect(transitionsFor(m, { id: 'u1', role: 'manager' }, 'leaveRequest', rec).map(t => t.id)).toEqual(['cancel']); expect(transitionsFor(m, { id: 'u2', role: 'manager' }, 'leaveRequest', rec).map(t => t.id)).toEqual(['approve', 'reject']); });
  it('counts both ends of a date range', () => { expect(daysInclusive('2027-03-28', '2027-03-29')).toBe(2); expect(daysInclusive('2027-01-01', null)).toBeNull(); });
  it('applies the balance at its exact limit', () => { expect(() => checkRules(m, 'leaveRequest', 'approve', rec, () => ({ daysLeft: 5 }))).not.toThrow(); expect(() => checkRules(m, 'leaveRequest', 'approve', rec, () => ({ daysLeft: 4 }))).toThrow(/longer than the days left/); });
});
