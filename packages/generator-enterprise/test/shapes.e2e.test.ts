// Three very different specs, each taken through the prototype and enterprise generators and every check.
import { appendFileSync } from 'node:fs';
import { chmod, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPrototype } from '@appforge/generator-prototype';
import { ScriptedProvider, Session } from '@appforge/llm';
import { parseSpec } from '@appforge/spec';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDatabase, type Database } from '../../../apps/api/src/db';
import { awkward, inventory, projects } from '../../../fixtures/more';
import { generateEnterprise, verifyEnterprise } from '../src/index';

let db: Database, dir: string;
beforeAll(async () => { dir = await mkdtemp(join(tmpdir(), 'appforge-shapes-')); await chmod(dir, 0o755); db = await openDatabase({ dataDir: join(dir, 'pg'), port: 54712 }); }); afterAll(async () => { await db?.stop(); await rm(dir, { recursive: true, force: true }); });
const plain = () => new Session(new ScriptedProvider(() => ({ accent: '#1d4ed8', seed: [], custom: [] })), 1, () => {});
describe.each([['inventory', inventory], ['projects', projects], ['awkward', awkward]])('%s', (name, spec) => {
  it('is a valid spec', () => { expect(parseSpec(spec)).toMatchObject({ ok: true }); });
  it('works as a prototype and as an enterprise app', async () => {
    const p = await buildPrototype({ dir: join(dir, name), spec, session: plain(), emit: () => {} }); expect(p.checks.flatMap(c => c.problems.map(x => x.text))).toEqual([]); if (process.env.VERBOSE) appendFileSync(process.env.VERBOSE, JSON.stringify([name, p.checks.map(c => [c.detail, c.notes])], null, 1));
    const e = join(dir, `${name}-e`); await generateEnterprise(e, spec, p.state); const r = await verifyEnterprise(e, spec.name, { adminUrl: db.adminUrl });
    expect(r.evidence.filter(x => x.status === 'failed').map(x => `${x.name}: ${x.summary}\n${x.log.slice(0, 2500)}`)).toEqual([]);
    if (process.env.VERBOSE) appendFileSync(process.env.VERBOSE, r.evidence.map(x => `\n${x.name}: ${x.summary}`).join('') + r.evidence.find(x => x.id === 'browser')!.log);
  });
});
