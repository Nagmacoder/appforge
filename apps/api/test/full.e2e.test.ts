// The whole journey through the real interface, server, PostgreSQL and generated apps.
// Model answers are hand-written (fixtures/leave.ts), so this tests the tool, not a model.
import { spawn, type ChildProcess } from 'node:child_process';
import { chmod, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { launchBrowser, ROOT } from '@appforge/generator-prototype';
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const PORT = 4710, base = `http://localhost:${PORT}`; let kid: ChildProcess, data: string, browser: Browser, page: Page, log = ''; const errors: string[] = []; const shots = process.env.SHOTS;
const boot = async () => {
  kid = spawn(process.execPath, ['--import', 'tsx', 'apps/api/src/main.ts'], { cwd: ROOT, env: { ...process.env, APPFORGE_PROVIDER: 'scripted', APPFORGE_PORT: String(PORT), APPFORGE_PREVIEW_PORT: '4711', APPFORGE_PG_PORT: '54711', APPFORGE_DATA_DIR: data, DATABASE_URL: '' } });
  for (const s of [kid.stdout, kid.stderr]) s!.on('data', b => { log += b; }); for (let i = 0; i < 200; i++) { if (kid.exitCode !== null) throw new Error(log); if (await fetch(`${base}/api/info`).then(r => r.ok, () => false)) return; await new Promise(r => setTimeout(r, 150)); } throw new Error(`Did not start: ${log}`);
};
const halt = () => new Promise<void>(r => { kid.once('exit', () => r()); kid.kill('SIGTERM'); });
beforeAll(async () => { // Inside the git-ignored data folder, as in real use, because some tools skip ignored files.
  await mkdir(join(ROOT, 'data'), { recursive: true }); data = await mkdtemp(join(ROOT, 'data', 'e2e-')); await chmod(data, 0o755); await boot(); browser = await launchBrowser(); page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.on('pageerror', e => errors.push(e.message)); });
afterAll(async () => { await browser?.close(); if (kid?.exitCode === null) await halt(); await rm(data, { recursive: true, force: true }); });
const shot = async (n: string) => { if (shots) await page.screenshot({ path: `${shots}/${n}.png` }); };
const id = () => page.url().split('#/')[1]!; const state = () => fetch(`${base}/api/projects/${id()}`).then(r => r.json()) as Promise<any>;
const post = (path: string, body: unknown = {}, headers = {}) => fetch(`${base}/api/projects/${id()}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const until = async (ok: (s: any) => boolean, ms = 180_000) => { const end = Date.now() + ms; for (;;) { const s = await state(); if (s.job?.status !== 'running' && ok(s)) return s; if (s.job?.status === 'failed') throw new Error(s.job.error); if (Date.now() > end) throw new Error(`Timed out: ${JSON.stringify(s.job)}`); await new Promise(r => setTimeout(r, 200)); } };
const say = async (t: string) => { await page.fill('#msg', t); await page.press('#msg', 'Enter'); };
const app = () => page.frameLocator('iframe[title="Preview of your app"]');

describe('from prompt to enterprise', () => {
  it('asks questions first', async () => {
    await page.goto(base); await shot('1-home'); await page.fill('#prompt', 'We need an app for employees to request leave and managers to approve it.'); await page.click('text=Plan my app');
    await page.waitForSelector('text=Who decides on a request?'); await shot('2-questions'); await page.click('text=Any manager');
  });
  it('shows a spec, and refuses to build before it is confirmed', async () => {
    await page.click('button:has-text("Write the spec")'); await page.waitForSelector('text=Confirm and build'); const r = await post('build'); expect(r.status).toBe(409); expect((await r.json()).error).toMatch(/Confirm the spec/); expect((await state()).versions).toHaveLength(0);
  });
  it('lets the user correct the spec by hand, and explains a broken one', async () => {
    await page.fill('input[aria-label="App name"]', 'Time Off'); await page.fill('input[aria-label="New field for Leave request"]', 'Cover person'); await page.click('button:has-text("Add"):not(:has-text("App"))'); await page.click('text=Save edits'); await page.waitForSelector('text=What changes'); await shot('3-spec');
    const s = await state(); expect(s.spec.spec.name).toBe('Time Off'); expect(s.spec.spec.entities[0].fields.at(-1)).toMatchObject({ id: 'coverPerson', label: 'Cover person' });
    const bad = structuredClone(s.spec.spec); bad.titleField = undefined; bad.workflows[0].transitions[0].to = 'nowhere'; const r = await fetch(`${base}/api/projects/${id()}/spec`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ spec: bad }) }); expect(r.status).toBe(422); expect(JSON.stringify(await r.json())).toContain('nowhere');
  });
  it('builds a prototype that runs in the sandboxed preview', async () => {
    await page.click('text=Confirm and build'); const s = await until(x => x.versions.length === 1); expect(s.versions[0].checks.map((c: any) => c.status)).toEqual(Array(5).fill('passed'));
    await app().locator('h1').waitFor(); await shot('4-prototype'); expect(await page.getAttribute('iframe', 'sandbox')).not.toContain('allow-same-origin');
    await app().locator('nav >> text=New request').click(); await app().locator('#f-coverPerson').waitFor(); await app().locator('#f-leaveType').selectOption('Annual'); await app().locator('#f-startDate').fill('2027-03-10'); await app().locator('#f-endDate').fill('2027-03-08'); await app().locator('button[type=submit]').click(); await app().locator('text=The last day cannot be before the first day.').waitFor();
    await app().locator('#f-endDate').fill('2027-03-12'); await app().locator('button[type=submit]').click(); await app().locator('[data-detail]').waitFor();
  });
  it('applies three follow-up changes in a row', async () => {
    await say('Make it purple and change the heading'); await until(x => x.versions.length === 2); await app().locator('text=Needs your attention').waitFor();
    await say('Add a half day option'); await until(x => x.versions.length === 3); await app().locator('nav >> text=New request').click(); await app().locator('#f-halfDay').waitFor();
    await say('Add a leave balance for each employee, and stop requests that exceed it.'); const s = await until(x => x.versions[0].number === 3 ? x.spec.status === 'proposed' : x.versions.length === 4);
    // The scripted spec drops the two added fields, so this counts as removing something and must wait for approval.
    expect(s.spec.status).toBe('proposed'); await page.waitForSelector('text=Apply change'); await shot('5-change'); await page.click('text=Apply change'); await until(x => x.versions.length === 4);
  });
  it('enforces the new balance rule', async () => {
    await app().locator('nav >> text=New request').click(); await app().locator('#f-balance option').nth(1).waitFor({ state: 'attached' }); await app().locator('#f-balance').selectOption({ index: 1 }); await app().locator('#f-leaveType').selectOption('Annual'); await app().locator('#f-startDate').fill('2027-01-01'); await app().locator('#f-endDate').fill('2028-12-31'); await app().locator('button[type=submit]').click(); await app().locator('text=This request is longer than the days left.').waitFor(); await shot('6-rule');
  });
  it('restores an earlier version together with its spec', async () => {
    await page.click('role=tab[name="Versions"]'); await page.locator('section', { hasText: 'Version 1' }).last().locator('text=Restore').click(); const s = await until(x => x.versions.length === 5); expect(s.spec.spec.entities).toHaveLength(1); expect(s.spec.status).toBe('confirmed'); await app().locator('text=Waiting for a decision').waitFor();
    await post('restore', { version: 4 }); const t = await until(x => x.versions.length === 6); expect(t.spec.spec.entities).toHaveLength(2);
  });
  it('waits before removing anything, and can discard', async () => { await say('Please remove the reason field'); const s = await until(x => x.spec.status === 'proposed'); expect(s.spec.diff.destructive).toHaveLength(1); await page.click('text=Discard change'); await until(x => x.spec.status === 'confirmed'); expect((await state()).versions).toHaveLength(6); });
  it('keeps other sites out', async () => { expect((await post('stop', {}, { origin: 'https://evil.example' })).status).toBe(403); expect((await post('stop', {}, { origin: 'null' })).status).toBe(403); expect((await fetch(`http://127.0.0.1:4711/${id()}/1/..%2f..%2f..%2fpostgres-password`)).status).toBe(404); });
  it('upgrades to a separate, verified production app', async () => {
    await page.click('role=tab[name="Enterprise"]'); await shot('7-upgrade'); await page.click('button:has-text("Upgrade version")'); const s = await until(x => !!x.enterprise, 400_000); const bad = s.enterprise.readiness.evidence.filter((e: any) => e.status === 'failed'); expect(bad.map((e: any) => `${e.name}: ${e.summary}\n${e.log.slice(-1500)}`)).toEqual([]);
    const by = Object.fromEntries(s.enterprise.readiness.requirements.map((r: any) => [r.name, r.status])); for (const n of ['Authentication', 'Role-based access', 'Production database', 'Separate services with a contract', 'Automated tests', 'Audit trail', 'Logging and error handling']) expect(by[n], n).toBe('passed');
    await page.waitForSelector('text=Readiness report'); await shot('8-readiness'); expect(s.versions).toHaveLength(6);
  });
  it('exports source with git history and nothing private', async () => { const r = await fetch(`${base}/api/projects/${id()}/download/enterprise`); const z = unzipSync(new Uint8Array(await r.arrayBuffer())); const n = Object.keys(z); expect(n.some(x => x.endsWith('/.git/HEAD'))).toBe(true); expect(n.some(x => /node_modules|\/\.env$/.test(x))).toBe(false); for (const f of ['compose.yaml', 'api/openapi.json', 'api/migrations/0000_start.sql', 'docs/readiness/README.md']) expect(n.some(x => x.endsWith(f)), f).toBe(true); });
  it('keeps everything after a restart', async () => { const before = await state(); await halt(); await boot(); const after = await state(); expect(after.versions).toHaveLength(before.versions.length); expect(after.enterprise.fromVersion).toBe(6); });
  it('had no errors in the interface', () => { expect(errors).toEqual([]); });
});
