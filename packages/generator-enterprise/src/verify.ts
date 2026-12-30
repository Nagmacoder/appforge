import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { run } from '@appforge/generator-prototype';
import pg from 'pg';
import { parse as yaml } from 'yaml';

export type Status = 'passed' | 'failed' | 'not_run';
export interface Evidence { id: string; name: string; status: Status; summary: string; command: string; log: string }
export interface Requirement { name: string; status: Status; checks: string[]; note: string }
export interface Readiness { app: string; createdAt: string; requirements: Requirement[]; evidence: Evidence[]; needsPeople: string[] }

const freePort = () => new Promise<number>((ok, no) => { const s = createServer(); s.once('error', no); s.listen(0, '127.0.0.1', () => { const p = (s.address() as { port: number }).port; s.close(() => ok(p)); }); });
const found = (tool: string) => (process.env.PATH ?? '').split(delimiter).some(d => existsSync(join(d, process.platform === 'win32' ? `${tool}.exe` : tool)));

export async function verifyEnterprise(dir: string, app: string, o: { adminUrl: string; signal?: AbortSignal; emit?: (t: string) => void }): Promise<Readiness> {
  const ev: Evidence[] = []; const node = process.execPath; const api = join(dir, 'api'), web = join(dir, 'web'); const bin = (d: string, p: string) => join(d, 'node_modules', p);
  const add = (e: Evidence) => { ev.push(e); };
  const cmd = async (id: string, name: string, cwd: string, c: string, args: string[], env: Record<string, string> = {}, label?: string, timeoutMs = 300_000) => {
    o.signal?.throwIfAborted(); o.emit?.(`Checking: ${name.toLowerCase()}`); const r = await run(c, args, { cwd, env, timeoutMs, signal: o.signal });
    const last = r.out.trim().split('\n').filter(l => l.trim()).slice(-1)[0] ?? '';
    add({ id, name, status: r.ok ? 'passed' : 'failed', summary: r.ok ? 'Passed' : (r.timedOut ? 'Timed out' : last).slice(0, 300), command: label ?? [c === node ? 'node' : c, ...args].join(' '), log: r.out }); return r;
  };
  const skip = (id: string, name: string, summary: string) => add({ id, name, status: 'not_run', summary, command: '', log: '' });
  const tsc = (d: string) => bin(d, 'typescript/bin/tsc'), lint = (d: string) => bin(d, 'oxlint/bin/oxlint');

  // Written once from the API, then compared by a separate run.
  await cmd('contract-write', 'API contract written', api, node, [bin(api, 'tsx/dist/cli.mjs'), 'src/contract.ts'], {}, 'npm run contract');
  await cmd('contract', 'Contract and web client match', api, node, [bin(api, 'tsx/dist/cli.mjs'), 'src/contract.ts', '--check'], {}, 'npm run contract:check');
  const client = join(web, 'src/generated/api.ts');
  if (existsSync(client)) {
    const good = await readFile(client, 'utf8'); await writeFile(client, good + '// drift\n');
    const r = await run(node, [bin(api, 'tsx/dist/cli.mjs'), 'src/contract.ts', '--check'], { cwd: api }); await writeFile(client, good);
    add({ id: 'drift', name: 'Contract check catches a mismatch', status: r.ok ? 'failed' : 'passed', summary: r.ok ? 'A changed client was not noticed' : 'A deliberately changed client was rejected', command: 'npm run contract:check, after altering the client', log: r.out });
  }
  await cmd('api-types', 'API type check', api, node, [tsc(api), '--noEmit'], {}, 'npm run typecheck (api)');
  await cmd('web-types', 'Web type check', web, node, [tsc(web), '--noEmit'], {}, 'npm run typecheck (web)');
  await cmd('lint', 'API lint', api, node, [lint(api), '--no-ignore', 'src', 'test'], {}, 'npm run lint (api)');
  await cmd('lint', 'Web lint', web, node, [lint(web), '--no-ignore', 'src'], {}, 'npm run lint (web)');
  await cmd('api-build', 'API build', api, node, [tsc(api), '-p', 'tsconfig.build.json'], {}, 'npm run build (api)');
  await cmd('web-build', 'Web build', web, node, [bin(web, 'vite/bin/vite.js'), 'build', '--logLevel', 'warn'], {}, 'npm run build (web)');

  const suites: [string, string, string][] = [['test-auth', 'Sign-in and people tests', 'test/auth.test.ts'], ['test-access', 'Permission and workflow tests', 'test/access.test.ts'], ['test-platform', 'Database, audit, input and operations tests', 'test/platform.test.ts']];
  for (const [id, name, file] of suites) {
    const r = await cmd(id, name, api, node, [bin(api, 'vitest/vitest.mjs'), 'run', file, '--reporter=verbose'], { TEST_DATABASE_URL: o.adminUrl }, `npm test -- ${file}`);
    const e = ev.at(-1)!; const n = r.out.match(/Tests\s+(.+)/)?.[1]; if (n) e.summary = n.trim();
  }
  await runningApp(dir, o, add);

  if (found('gitleaks')) await cmd('secrets', 'Secret scan (Gitleaks)', dir, 'gitleaks', ['dir', '.', '--redact', '--no-banner', '--max-archive-depth', '0']); else skip('secrets', 'Secret scan (Gitleaks)', 'Gitleaks is not installed here. The pipeline runs it.');
  if (found('osv-scanner')) await cmd('deps', 'Dependency scan (OSV-Scanner)', dir, 'osv-scanner', ['scan', 'source', '-L', 'api/package-lock.json', '-L', 'web/package-lock.json']);
  else {
    const npm = join(node, '../../lib/node_modules/npm/bin/npm-cli.js'); const win = join(node, '../node_modules/npm/bin/npm-cli.js'); const cli = [npm, win].find(existsSync);
    if (!cli) skip('deps', 'Dependency scan', 'Neither OSV-Scanner nor npm was found.');
    else { const logs: string[] = []; let ok = true, ran = true; for (const d of [api, web]) { const r = await run(node, [cli, 'audit', '--package-lock-only', '--audit-level=high'], { cwd: d, timeoutMs: 60_000 }); logs.push(r.out); if (!r.ok) { ok = false; if (!/vulnerabilit/.test(r.out)) ran = false; } } add({ id: 'deps', name: 'Dependency scan (npm audit)', status: ran ? (ok ? 'passed' : 'failed') : 'not_run', summary: !ran ? 'npm audit could not reach the registry' : ok ? 'No high-severity problems. OSV-Scanner is not installed here; the pipeline runs it.' : 'High-severity problems found', command: 'npm audit --audit-level=high (api, web)', log: logs.join('\n') }); }
  }
  if (found('semgrep')) await cmd('sast', 'Static analysis (Semgrep)', dir, 'semgrep', ['scan', '--config', 'security/semgrep.yml', '--error', '--metrics', 'off', '--disable-version-check', '--no-git-ignore', 'api/src', 'web/src']); else skip('sast', 'Static analysis (Semgrep)', 'Semgrep is not installed here. The pipeline runs it.');
  await pipeline(dir, add);

  const docker = found('docker') && (await run('docker', ['info'], { cwd: dir, timeoutMs: 15_000 })).ok;
  if (found('docker')) await cmd('compose-config', 'Compose file is valid', dir, 'docker', ['compose', 'config', '--quiet'], { POSTGRES_PASSWORD: 'check-only' }); else skip('compose-config', 'Compose file is valid', 'Docker is not installed here.');
  if (docker) await compose(dir, o, add); else skip('compose', 'Starts from clean with Docker Compose', 'No Docker engine is running here, so the images were not built.');
  if (found('helm')) { await cmd('helm', 'Helm chart lints', dir, 'helm', ['lint', 'deploy/helm']); if (ev.at(-1)!.status === 'passed') await cmd('helm', 'Helm chart renders', dir, 'helm', ['template', 'app', 'deploy/helm']); } else skip('helm', 'Helm chart lints and renders', 'Helm is not installed here.');

  const need = (name: string, checks: string[], note: string): Requirement => {
    const hit = checks.flatMap(c => { const m = ev.filter(e => e.id === c); return m.length ? m.map(e => e.status) : ['not_run' as Status]; });
    return { name, checks, note, status: hit.includes('failed') ? 'failed' : hit.includes('not_run') ? 'not_run' : 'passed' };
  };
  return {
    app, createdAt: new Date().toISOString(), evidence: ev,
    requirements: [
      need('Authentication', ['test-auth'], 'Email and password, protected session cookies, CSRF tokens and sign-in limits.'),
      need('Role-based access', ['test-access'], 'Every role, record type and action tested against the real API. Anything not granted is refused.'),
      need('Production database', ['test-platform'], 'PostgreSQL with committed migrations and constraints, applied to an empty database.'),
      need('Separate services with a contract', ['contract', 'drift', 'api-types', 'web-types', 'api-build', 'web-build'], 'OpenAPI contract, with the web client generated from it.'),
      need('Automated tests', ['test-auth', 'test-access', 'test-platform', 'browser'], 'API tests on real PostgreSQL, and a browser test of the running app.'),
      need('Build pipeline', ['pipeline', 'lint'], 'GitHub Actions file. It is checked here, and first runs when you push to GitHub.'),
      need('Security checks', ['secrets', 'deps', 'sast', 'test-platform'], 'Secrets, dependencies, static analysis and input validation.'),
      need('Logging and error handling', ['test-platform'], 'Structured logs with request ids, one error format, health and readiness checks.'),
      need('Audit trail', ['test-platform', 'test-access'], 'Written in the same transaction as each change, and cannot be edited.'),
      need('Deployable on your own servers', ['compose-config', 'compose'], 'Non-root Docker images with Compose.'),
      need('Deployable to Kubernetes', ['helm'], 'Helm chart for any cloud.'),
    ],
    needsPeople: ['TLS certificates and a domain name', 'Backups, and a practised restore', 'Single sign-on, if you need it', 'Monitoring and alerts', 'Load testing', 'A penetration test', 'Privacy and data retention rules', 'Moving any existing data in'],
  };
}

async function waitFor(url: string, p: ChildProcess, ms = 30_000) { const end = Date.now() + ms; while (Date.now() < end) { if (p.exitCode !== null) throw new Error('The process stopped early'); try { if ((await fetch(url)).ok) return; } catch { /* not up yet */ } await new Promise(r => setTimeout(r, 200)); } throw new Error(`No answer from ${url}`); }

/** Starts the built API and web app on an empty database, then runs the browser test. */
async function runningApp(dir: string, o: { adminUrl: string; signal?: AbortSignal; emit?: (t: string) => void }, add: (e: Evidence) => void) {
  o.emit?.('Checking: the running app, in a browser'); const name = `run_${randomBytes(6).toString('hex')}`; const c = new pg.Client({ connectionString: o.adminUrl }); let log = ''; const kids: ChildProcess[] = []; let made = false;
  const env = (x: Record<string, string>) => ({ ...Object.fromEntries(['PATH', 'HOME', 'SystemRoot', 'TEMP', 'TMP'].flatMap(k => (process.env[k] ? [[k, process.env[k]!]] : []))), ...x });
  const start = (cwd: string, args: string[], e: Record<string, string>) => { const p = spawn(process.execPath, args, { cwd, env: env(e), stdio: ['ignore', 'pipe', 'pipe'] }); kids.push(p); for (const s of [p.stdout, p.stderr]) s!.on('data', (b: Buffer) => { if (log.length < 100_000) log += b; }); return p; };
  try {
    await c.connect(); await c.query(`create database "${name}"`); made = true; const url = new URL(o.adminUrl); url.pathname = `/${name}`; const [ap, wp] = [await freePort(), await freePort()]; const site = `http://127.0.0.1:${wp}`; const pw = randomBytes(18).toString('base64url');
    const a = start(join(dir, 'api'), ['dist/main.js'], { DATABASE_URL: url.href, HOST: '127.0.0.1', PORT: String(ap), PUBLIC_URL: site, ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: pw, LOG_LEVEL: 'warn' }); await waitFor(`http://127.0.0.1:${ap}/ready`, a);
    const w = start(join(dir, 'web'), ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(wp), '--strictPort'], { API_URL: `http://127.0.0.1:${ap}` }); await waitFor(site, w);
    const r = await run(process.execPath, ['main.mjs'], { cwd: join(dir, 'e2e'), timeoutMs: 240_000, signal: o.signal, env: { BASE_URL: site, ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: pw, CHROMIUM_PATH: process.env.APPFORGE_CHROMIUM_PATH ?? '' } });
    add({ id: 'browser', name: 'Browser test of the running app', status: r.ok ? 'passed' : 'failed', summary: r.ok ? `${(r.out.match(/^ok /gm) ?? []).length} steps passed` : r.out.trim().split('\n').find(l => l.startsWith('FAIL'))?.slice(0, 300) ?? 'Failed', command: 'npm test (e2e), against the built api and web', log: r.out + (r.ok ? '' : `\n--- server output ---\n${log}`) });
  } catch (e) { add({ id: 'browser', name: 'Browser test of the running app', status: 'failed', summary: String(e).slice(0, 300), command: 'npm test (e2e)', log }); }
  finally { for (const k of kids) k.kill('SIGKILL'); if (made) await c.query(`drop database "${name}" with (force)`).catch(() => {}); await c.end().catch(() => {}); }
}

/** The workflow must parse, and every npm script it calls must exist. */
async function pipeline(dir: string, add: (e: Evidence) => void) {
  const bad: string[] = [];
  try {
    const w = yaml(await readFile(join(dir, '.github/workflows/ci.yml'), 'utf8')) as { jobs: Record<string, { defaults?: { run?: { 'working-directory'?: string } }; needs?: string[]; steps: { run?: string; uses?: string }[] }> };
    for (const [n, j] of Object.entries(w.jobs)) { for (const x of j.needs ?? []) if (!w.jobs[x]) bad.push(`${n} needs unknown job ${x}`); const d = j.defaults?.run?.['working-directory']; const scripts = d ? Object.keys(JSON.parse(await readFile(join(dir, d, 'package.json'), 'utf8')).scripts) : []; for (const s of j.steps) { if (!s.run && !s.uses) bad.push(`${n} has an empty step`); const m = s.run?.match(/^npm run (\S+)$/); if (m && !scripts.includes(m[1]!)) bad.push(`${n}: no script "${m[1]}"`); } }
  } catch (e) { bad.push(String(e)); }
  add({ id: 'pipeline', name: 'Pipeline file is valid', status: bad.length ? 'failed' : 'passed', summary: bad[0] ?? 'Parses, and every script it calls exists. The jobs themselves run on GitHub.', command: 'read .github/workflows/ci.yml', log: bad.join('\n') });
}

async function compose(dir: string, o: { signal?: AbortSignal; emit?: (t: string) => void }, add: (e: Evidence) => void) {
  o.emit?.('Checking: building and starting the Docker images'); const tmp = await mkdtemp(join(tmpdir(), 'appforge-')); const port = await freePort(); const p = `check${randomBytes(4).toString('hex')}`; const pw = randomBytes(12).toString('hex');
  await cp(dir, tmp, { recursive: true, filter: s => !/[\\/](node_modules|dist|\.git)([\\/]|$)/.test(s.slice(dir.length)) }); await writeFile(join(tmp, '.env'), `POSTGRES_PASSWORD=${pw}\nADMIN_EMAIL=admin@example.com\nADMIN_PASSWORD=${pw}\nWEB_PORT=${port}\nPUBLIC_URL=http://127.0.0.1:${port}\n`);
  const r = await run('docker', ['compose', '-p', p, 'up', '-d', '--build', '--wait'], { cwd: tmp, timeoutMs: 900_000, signal: o.signal }); let ok = r.ok, log = r.out;
  if (ok) { const b = await run(process.execPath, ['main.mjs'], { cwd: join(dir, 'e2e'), timeoutMs: 240_000, env: { BASE_URL: `http://127.0.0.1:${port}`, ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: pw, CHROMIUM_PATH: process.env.APPFORGE_CHROMIUM_PATH ?? '' } }); ok = b.ok; log += b.out; }
  await run('docker', ['compose', '-p', p, 'down', '-v', '--rmi', 'local'], { cwd: tmp, timeoutMs: 120_000 }); await rm(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  add({ id: 'compose', name: 'Starts from clean with Docker Compose', status: ok ? 'passed' : 'failed', summary: ok ? 'Built, started and passed the browser test' : 'Did not start or did not pass the browser test', command: 'docker compose up -d --build --wait, then npm test (e2e)', log });
}

const word = { passed: 'Passed', failed: 'Failed', not_run: 'Not run' } as const;
export function readinessMarkdown(r: Readiness): string {
  return `# Readiness report: ${r.app}\n\nChecked ${r.createdAt}. Each line links to the output that supports it.\n\n| Requirement | Result | What it covers |\n|---|---|---|\n${r.requirements.map(x => `| ${x.name} | ${word[x.status]} | ${x.note} |`).join('\n')}\n\n## Evidence\n\n| Check | Result | Detail | Command |\n|---|---|---|---|\n${r.evidence.map((e, i) => `| [${e.name}](evidence/${String(i + 1).padStart(2, '0')}-${e.id}.log) | ${word[e.status]} | ${e.summary.replaceAll('|', '\\|').replaceAll('\n', ' ')} | ${e.command ? `\`${e.command.replaceAll('|', '\\|')}\`` : ''} |`).join('\n')}\n\nA requirement counts as passed only when every check behind it ran and passed.\n\n## Still needs people\n\n${r.needsPeople.map(x => `- ${x}`).join('\n')}\n`;
}
export async function writeReadiness(dir: string, r: Readiness) {
  const d = join(dir, 'docs/readiness'); await rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); await mkdir(join(d, 'evidence'), { recursive: true }); await writeFile(join(d, 'README.md'), readinessMarkdown(r));
  for (const [i, e] of r.evidence.entries()) await writeFile(join(d, 'evidence', `${String(i + 1).padStart(2, '0')}-${e.id}.log`), `$ ${e.command || '(not run)'}\n${e.summary}\n\n${e.log.replaceAll(dir, '.')}`);
}
