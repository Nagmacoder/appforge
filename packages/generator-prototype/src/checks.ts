import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, resolve, sep } from 'node:path';
import type { AppSpec } from '@appforge/spec';
import { chromium, type Browser, type Frame } from 'playwright';
import { listFiles, readText, sourceProblems } from './files';
import { run } from './run';

export interface CheckResult { name: string; status: 'passed' | 'failed' | 'not_run'; detail: string; notes: string[]; problems: Problem[]; ms: number }
export interface Problem { text: string; screen?: string; file?: string }

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png' };
export const SANDBOX = 'allow-scripts allow-forms allow-modals';

/** Serves built files. The page has an opaque origin, so assets need an open CORS header; the policy blocks all network calls. */
export function serveStatic(root: string, path: string, res: ServerResponse) {
  const base = resolve(root); let p = '';
  try { p = resolve(base, '.' + decodeURIComponent(path === '/' ? '/index.html' : path)); } catch { /* bad escape */ }
  if (!p.startsWith(base + sep) || !existsSync(p) || !statSync(p).isFile()) { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); return; }
  res.writeHead(200, {
    'content-type': TYPES[extname(p)] ?? 'application/octet-stream', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
    'content-security-policy': `sandbox ${SANDBOX}; default-src 'none'; script-src http: https:; style-src http: https: 'unsafe-inline'; img-src data: http: https:; font-src data: http: https:; connect-src 'none'; form-action 'none'; base-uri 'none'`.replaceAll('http: https:', '__SELF__').replaceAll('__SELF__', `http://${res.req.headers.host}`),
  });
  createReadStream(p).pipe(res);
}

async function check(name: string, f: () => Promise<{ detail: string; problems?: Problem[]; notes?: string[] }>): Promise<CheckResult> {
  const t = Date.now();
  try { const r = await f(); return { name, status: r.problems?.length ? 'failed' : 'passed', detail: r.detail, problems: r.problems ?? [], notes: r.notes ?? [], ms: Date.now() - t }; }
  catch (e) { const text = e instanceof Error ? e.message : String(e); return { name, status: 'failed', detail: text, problems: [{ text }], notes: [], ms: Date.now() - t }; }
}

const fileProblems = (out: string): Problem[] => out.split('\n').filter(l => /error/i.test(l)).slice(0, 30).map(text => ({ text, file: text.replaceAll('\\', '/').match(/src\/(?:pages|components)\/[A-Za-z0-9]+\.tsx/)?.[0] }));

export async function runChecks(dir: string, spec: AppSpec, o: { modelFiles: string[]; signal?: AbortSignal; onStart?: (name: string) => void }): Promise<CheckResult[]> {
  const out: CheckResult[] = [];
  const step = async (name: string, f: Parameters<typeof check>[1]) => { o.signal?.throwIfAborted(); o.onStart?.(name); const r = await check(name, f); out.push(r); return r.status === 'passed'; };
  const node = process.execPath;
  const go = await step('Import and path rules', async () => {
    const problems: Problem[] = [];
    for (const f of o.modelFiles) for (const text of sourceProblems(f, await readText(dir, f))) problems.push({ text, file: f });
    return { detail: `${o.modelFiles.length} model-written files checked`, problems };
  }) && await step('Type check', async () => {
    const r = await run(node, ['node_modules/typescript/bin/tsc', '--noEmit', '--pretty', 'false'], { cwd: dir, signal: o.signal });
    return { detail: r.ok ? 'No type errors' : r.out.slice(0, 6000), problems: r.ok ? [] : fileProblems(r.out).concat(/error/i.test(r.out) ? [] : [{ text: r.timedOut ? 'Timed out' : r.out.slice(0, 1000) || 'Failed' }]) };
  }) && await step('Production build', async () => {
    const r = await run(node, ['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'warn'], { cwd: dir, signal: o.signal });
    return { detail: r.ok ? 'Built' : r.out.slice(0, 6000), problems: r.ok ? [] : [...fileProblems(r.out), ...(/error/i.test(r.out) ? [] : [{ text: r.out.slice(0, 1000) || 'Failed' }])] };
  });
  if (go) {
    let browser: Browser | undefined, server: Server | undefined;
    try {
      server = createServer((q, s) => {
        const u = new URL(q.url ?? '/', 'http://x');
        if (u.pathname === '/__host') { s.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><link rel="icon" href="data:,"><iframe style="width:1200px;height:800px;border:0" sandbox="${SANDBOX}" src="/index.html?role=${encodeURIComponent(u.searchParams.get('role') ?? '')}"></iframe>`); return; }
        serveStatic(join(dir, 'dist'), u.pathname, s);
      });
      await new Promise<void>(r => server!.listen(0, '127.0.0.1', r));
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      browser = await launchBrowser(); const b = browser;
      const ok = await step('Every screen opens, for every role', () => smoke(b, base, spec));
      if (ok) await step('Adding records and workflow steps work', () => coverage(b, base, spec));
    } catch (e) { const text = String(e).slice(0, 600); out.push({ name: 'Browser checks', status: 'failed', detail: text, problems: [{ text }], notes: [], ms: 0 }); }
    finally { await browser?.close(); server?.close(); }
  }
  for (const name of ['Import and path rules', 'Type check', 'Production build', 'Every screen opens, for every role', 'Adding records and workflow steps work'])
    if (!out.some(c => c.name === name)) out.push({ name, status: 'not_run', detail: 'Skipped because an earlier check failed', problems: [], notes: [], ms: 0 });
  return out;
}

async function openAs(b: Browser, base: string, role: string, onError: (t: string) => void) {
  const page = await b.newPage({ viewport: { width: 1280, height: 860 } });
  page.on('pageerror', e => onError(`Uncaught error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') onError(`Console error: ${m.text()}`); });
  await page.goto(`${base}/__host?role=${role}`);
  const el = await page.waitForSelector('iframe'); const frame = (await el.contentFrame())!;
  await frame.waitForFunction(() => !!(globalThis as any).__prototype && !!document.querySelector('main'), null, { timeout: 15_000 });
  return { page, frame };
}
const settle = async (f: Frame, sel: string) => { await f.waitForSelector(sel, { timeout: 8000 }); await f.waitForFunction(() => !document.querySelector('main [role=status]'), null, { timeout: 8000 }).catch(() => {}); };

async function smoke(b: Browser, base: string, spec: AppSpec) {
  const problems: Problem[] = [], notes: string[] = []; let n = 0;
  for (const role of spec.roles) {
    let at = '';
    const { page, frame } = await openAs(b, base, role.id, text => problems.push({ text: `${at || 'start'} as ${role.name}: ${text}`, screen: at || undefined }));
    for (const s of spec.screens.filter(x => x.roles.includes(role.id))) {
      at = s.id; let hash = `#/${s.id}`;
      if (s.type === 'detail') {
        const id = await frame.evaluate(async e => (await (globalThis as any).__prototype.client.list(e))[0]?.id, s.entity!);
        if (!id) { notes.push(`${s.name} as ${role.name}: no example record to open`); continue; }
        hash += `/${id}`;
      }
      await frame.evaluate(h => { (globalThis as any).__prototype.errors.length = 0; location.hash = h; }, hash);
      try {
        await settle(frame, `[data-screen="${s.id}"], [data-testid=page-crash]`); n++;
        const state = await frame.evaluate(() => ({ crash: !!document.querySelector('[data-testid=page-crash]'), text: document.querySelector('[data-screen]')?.textContent?.trim().length ?? 0, alert: document.querySelector('main [role=alert]')?.textContent }));
        const thrown = await frame.evaluate(() => [...new Set((globalThis as any).__prototype.errors as string[])]);
        for (const t of thrown) problems.push({ text: `${s.name} as ${role.name}: ${t}`, screen: s.id });
        if (state.crash) problems.push({ text: `${s.name} as ${role.name} crashed`, screen: s.id });
        else if (state.text < 3) problems.push({ text: `${s.name} as ${role.name} is blank`, screen: s.id });
        else if (state.alert) problems.push({ text: `${s.name} as ${role.name} shows an error: ${state.alert}`, screen: s.id });
      } catch { problems.push({ text: `${s.name} as ${role.name} did not open`, screen: s.id }); }
    }
    await page.close();
  }
  return { detail: `${n} screen and role combinations opened`, problems, notes };
}

async function coverage(b: Browser, base: string, spec: AppSpec) {
  const problems: Problem[] = [], notes: string[] = []; let done = 0;
  const can = (r: string, e: string, a: string) => spec.permissions.find(p => p.role === r && p.entity === e && p.action === a)?.scope ?? 'none';
  // Fill in and submit each form screen as a person would.
  for (const s of spec.screens.filter(x => x.type === 'form')) {
    const role = s.roles[0]!; const e = spec.entities.find(x => x.id === s.entity)!;
    const { page, frame } = await openAs(b, base, role, text => problems.push({ text: `${s.name}: ${text}`, screen: s.id }));
    await frame.evaluate(h => { location.hash = h; }, `#/${s.id}`); await settle(frame, `[data-screen="${s.id}"]`);
    if (!await frame.$(`form[data-form="${e.id}"]`)) { notes.push(`${s.name}: custom form, submitted through the data client only`); await page.close(); continue; }
    let dates = 0; let missing = '';
    for (const f of e.fields) {
      const el = await frame.$(`#f-${f.id}`); if (!el) continue;
      if (['enum', 'ref', 'user'].includes(f.type)) {
        const v = await el.evaluate(x => [...(x as HTMLSelectElement).options].map(q => q.value).filter(Boolean)[0]);
        if (v) await el.selectOption(v); else if (f.required) missing = f.label;
      } else if (f.type === 'boolean') await el.check();
      else if (f.type === 'date') await el.fill(new Date(Date.now() + (30 + dates++) * 86_400_000).toISOString().slice(0, 10));
      else if (f.type === 'datetime') await el.fill(new Date(Date.now() + (30 + dates++) * 86_400_000).toISOString().slice(0, 16));
      else if (f.type === 'number' || f.type === 'integer') await el.fill(String(f.min ?? 1));
      else await el.fill(f.type === 'email' ? 'new.person@example.com' : f.type === 'url' ? 'https://example.com/new' : `New ${f.label}`);
    }
    if (missing) { notes.push(`${s.name}: ${role} has no ${missing} to choose, so the form was not submitted`); await page.close(); continue; }
    const count = () => frame.evaluate(async x => (await (globalThis as any).__prototype.client.list(x)).length, e.id);
    const canRead = can(role, e.id, 'read') !== 'none'; const before = canRead ? await count() : 0;
    await frame.click(`form[data-form="${e.id}"] button[type=submit]`); await page.waitForTimeout(400);
    const alert = await frame.evaluate(() => document.querySelector('form [role=alert]')?.textContent ?? null);
    const isRule = spec.rules.some(r => r.message === alert);
    if (isRule) notes.push(`${s.name}: example entry was stopped by the rule "${alert}"`);
    else if (canRead && await count() !== before + 1) problems.push({ text: `${s.name}: submitting valid values did not add a record. ${alert ?? ''}`, screen: s.id });
    else done++;
    await page.close();
  }
  // Exercise every entity and workflow step through the data client.
  const { page, frame } = await openAs(b, base, spec.roles[0]!.id, text => problems.push({ text }));
  const r = await frame.evaluate(async () => {
    const { client, meta, users, setActor, reset } = (globalThis as any).__prototype; const bad: string[] = [], info: string[] = []; let ok = 0;
    for (const w of meta.workflows) for (const t of w.transitions) {
      reset(); let hit = false, why = 'no example record was in the right state';
      for (const u of users) {
        if (hit || !t.roles.includes(u.role)) continue; setActor(u);
        for (const rec of await client.list(w.entity)) {
          if (!t.from.includes(rec.status)) continue;
          try { const x = await client.action(w.entity, rec.id, t.id); if (x.status !== t.to) bad.push(`${w.entity}: ${t.label} left the status at ${x.status}`); hit = true; ok++; break; }
          catch (e: any) { why = e.message; if (!['rule_failed', 'not_allowed', 'missing_link'].includes(e.code)) bad.push(`${w.entity}: ${t.label} failed: ${e.message}`); }
        }
      }
      if (!hit) info.push(`${w.entity}: "${t.label}" was not completed (${why})`);
    }
    for (const e of meta.entities) {
      reset(); const all: any[] = []; for (const v of users) { setActor(v); try { all.push(...await client.list(e.id)); } catch { /* cannot read */ } }
      const may = users.filter((x: any) => meta.permissions.some((p: any) => p.role === x.role && p.entity === e.id && p.action === 'create' && p.scope !== 'none'));
      const u = may.find((x: any) => !e.ownerField || all.some(q => q[e.ownerField] === x.id)) ?? may[0];
      if (!u) { info.push(`${e.name}: no role may add one`); continue; }
      const src = all.find(q => !e.ownerField || q[e.ownerField] === u.id);
      setActor(u); if (!src) { info.push(`${e.name}: no example to copy`); continue; }
      const copy = { ...src };
      for (const f of e.fields) if (f.unique) { if (f.type === 'email') copy[f.id] = `x${Date.now()}@example.com`; else if (['text', 'longtext'].includes(f.type)) copy[f.id] = `New ${Date.now()}`; else if (['number', 'integer'].includes(f.type)) copy[f.id] = (f.max ?? 1e6) - 1; }
      try { await client.create(e.id, copy); ok++; } catch (x: any) { if (x.code === 'rule_failed' || (x.fields && Object.values(x.fields).every((q: any) => /already used|not found/.test(q)))) info.push(`${e.name}: example copy was refused (${x.message})`); else bad.push(`${e.name}: could not add a record: ${x.message} ${JSON.stringify(x.fields ?? '')}`); }
    }
    return { bad, info, ok };
  });
  await page.close();
  return { detail: `${done + r.ok} actions completed`, problems: [...problems, ...r.bad.map(text => ({ text }))], notes: [...notes, ...r.info] };
}
export { listFiles };
/** Set APPFORGE_CHROMIUM_PATH to use an installed Chromium instead of Playwright's download. */
export const launchBrowser = () => chromium.launch({ executablePath: process.env.APPFORGE_CHROMIUM_PATH || undefined });
