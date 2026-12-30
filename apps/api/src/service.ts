import { EventEmitter } from 'node:events';
import { cp, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { assess, buildPrototype, draftSpec, listFiles, move, planChange, readText, type AppState, type CheckResult, type ChangePlan } from '@appforge/generator-prototype';
import { commitAll, generateEnterprise, git, pushProject, verifyEnterprise, writeReadiness, zipProject, type Readiness } from '@appforge/generator-enterprise';
import { Session, type Provider } from '@appforge/llm';
import { diffSpecs, parseSpec, type AppSpec, type Assessment } from '@appforge/spec';
import type pg from 'pg';

export class HttpError extends Error { constructor(public status: number, message: string, public details?: string[]) { super(message); } }
interface SpecRow { id: string; number: number; spec: AppSpec; status: string; plan: Pick<ChangePlan, 'edits' | 'accent' | 'reply'> | null; note: string }
interface AppRow { id: string; number: number; spec_id: string; state: AppState; commit_hash: string; note: string; checks: CheckResult[]; repairs: number; fallbacks: string[]; created_at: string }
export interface Enterprise { fromVersion: number; ok: boolean; readiness: Readiness }
type Job = { id: string; session: Session; emit: (t: string) => void; checks: (c: CheckResult[]) => Promise<void> };

const PLANNED = ['Real sign-in, with passwords stored safely', 'Permissions enforced on the server for every role', 'A PostgreSQL database with migrations', 'Separate web and API services with a written contract', 'Automated tests and a GitHub Actions pipeline', 'Checks for secrets, vulnerable packages and unsafe code', 'Structured logs, clear errors and a permanent activity log', 'Docker and Kubernetes files for your own servers', 'All the source code, in a git repository you own'];

export class Service {
  readonly events = new EventEmitter().setMaxListeners(200);
  private running = new Map<string, { project: string; abort: AbortController; done: Promise<void> }>();
  constructor(private o: { pool: pg.Pool; adminUrl: string; dataDir: string; provider: () => Promise<Provider>; maxCostUsd: number }) {}

  private async q<T = any>(sql: string, args: unknown[] = []): Promise<T[]> { return (await this.o.pool.query(sql, args)).rows; }
  private dir = (project: string, ...rest: string[]) => join(this.o.dataDir, 'projects', project, ...rest);
  previewDir = (project: string, version: number) => this.dir(project, 'previews', String(version));
  private ping = (project: string) => { this.events.emit(project); };

  /** Work that was cut off by a restart is marked as stopped, so a project never stays stuck. */
  async recover() { await this.q(`update jobs set status = 'stopped', ended_at = now(), error = 'The tool was restarted' where status = 'running'`); }
  async shutdown() { const all = [...this.running.values()]; for (const r of all) r.abort.abort(); await Promise.allSettled(all.map(r => r.done)); }
  private say = (project: string, role: 'user' | 'assistant' | 'error', content: string) => this.q('insert into messages (project_id, role, content) values ($1,$2,$3)', [project, role, content]);

  private async project(id: string) {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(404, 'Project not found');
    const [p] = await this.q<{ id: string; name: string; prompt: string; stage: string; assessment: Assessment | null; answers: Record<string, string> | null; enterprise: Enterprise | null }>('select * from projects where id = $1', [id]);
    if (!p) throw new HttpError(404, 'Project not found'); return p;
  }
  private latestSpec = async (id: string, status?: string) => (await this.q<SpecRow>(`select * from spec_versions where project_id = $1 and status <> 'discarded' ${status ? 'and status = $2' : ''} order by number desc limit 1`, status ? [id, status] : [id]))[0];
  private apps = (id: string) => this.q<AppRow>('select * from app_versions where project_id = $1 order by number desc', [id]);
  private latestApp = async (id: string) => (await this.q<AppRow>('select * from app_versions where project_id = $1 order by number desc limit 1', [id]))[0];
  private specById = async (id: string) => (await this.q<SpecRow>('select * from spec_versions where id = $1', [id]))[0]!;
  private addSpec = async (project: string, spec: AppSpec, status: string, note: string, plan: unknown = null) =>
    (await this.q<SpecRow>(`insert into spec_versions (project_id, number, spec, status, note, plan) values ($1, (select coalesce(max(number),0)+1 from spec_versions where project_id = $1), $2, $3, $4, $5) returning *`, [project, JSON.stringify(spec), status, note, plan && JSON.stringify(plan)]))[0]!;

  /** One job at a time per project, enforced by the database. */
  private async start(project: string, kind: string, work: (j: Job) => Promise<void>): Promise<string> {
    const provider = kind === 'enterprise' || kind === 'restore' ? null : await this.o.provider().catch((e: Error) => { throw new HttpError(503, e.message); });
    let id: string;
    try { id = (await this.q<{ id: string }>('insert into jobs (project_id, kind) values ($1,$2) returning id', [project, kind]))[0]!.id; }
    catch (e) { if ((e as { code?: string }).code === '23505') throw new HttpError(409, 'Something is already running for this project. Wait for it to finish, or stop it.'); throw e; }
    const abort = new AbortController(); let chain: Promise<unknown> = Promise.resolve();
    const session = new Session(provider ?? { name: 'none', call: () => Promise.reject(new Error('This step does not use a model')) }, this.o.maxCostUsd, async c => {
      await this.q('insert into model_calls (job_id, provider, model, task, attempt, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd, ms, ok, error) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)', [id, c.provider, c.model, c.task, c.attempt, c.input, c.output, c.cacheRead, c.cacheWrite, c.costUsd, c.ms, c.ok, c.error ?? null]);
      await this.q('update jobs set cost_usd = cost_usd + $2 where id = $1', [id, c.costUsd ?? 0]); this.ping(project);
    }, abort.signal);
    const emit = (text: string) => { chain = chain.then(() => this.q('insert into job_events (job_id, text) values ($1,$2)', [id, text])).then(() => this.ping(project)).catch(() => {}); };
    session.notice = emit;
    const finish = async (status: string, error?: string) => { await chain; await this.q('update jobs set status = $2, error = $3, ended_at = now() where id = $1', [id, status, error ?? null]); };
    const done = (async () => {
      try { await work({ id, session, emit, checks: async c => { await this.q('update jobs set checks = $2 where id = $1', [id, JSON.stringify(c)]); } }); await finish('done'); }
      catch (e) {
        const stopped = abort.signal.aborted; const m = e instanceof Error ? e.message : String(e);
        await finish(stopped ? 'stopped' : 'failed', stopped ? 'Stopped' : m).catch(() => {}); await this.say(project, 'error', stopped ? 'Stopped. Nothing was changed.' : m).catch(() => {});
      } finally { this.running.delete(id); this.ping(project); }
    })();
    this.running.set(id, { project, abort, done }); this.ping(project); return id;
  }
  async stop(project: string) { for (const r of this.running.values()) if (r.project === project) r.abort.abort(); }
  /** For scripts and tests. */
  async settled(project: string) { for (const r of [...this.running.values()]) if (r.project === project) await r.done; }

  list = () => this.q(`select p.id, p.name, p.stage, p.created_at, (select max(number) from app_versions a where a.project_id = p.id) as version from projects p order by created_at desc limit 100`);
  async remove(id: string) { await this.project(id); await this.stop(id); await this.settled(id); await this.q('delete from projects where id = $1', [id]); await rm(this.dir(id), { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }

  async state(id: string) {
    const p = await this.project(id); const draft = await this.latestSpec(id); const [app] = await this.apps(id); const base = app ? (await this.specById(app.spec_id)).spec : undefined;
    const [job] = await this.q(`select id, kind, status, error, checks, cost_usd, started_at, ended_at from jobs where project_id = $1 order by started_at desc limit 1`, [id]);
    const pending = !!draft && ['draft', 'proposed'].includes(draft.status);
    const prior = draft && !app ? (await this.q<SpecRow>(`select * from spec_versions where project_id = $1 and number < $2 and status <> 'discarded' order by number desc limit 1`, [id, draft.number]))[0]?.spec : base;
    return {
      project: { id: p.id, name: p.name, prompt: p.prompt, stage: p.stage, assessment: p.assessment, answers: p.answers },
      messages: await this.q('select id, role, content from messages where project_id = $1 order by id', [id]),
      spec: draft ? { id: draft.id, number: draft.number, spec: draft.spec, status: draft.status, note: draft.note, diff: prior && pending ? diffSpecs(prior, draft.spec) : null } : null,
      versions: (await this.apps(id)).map(a => ({ number: a.number, note: a.note, createdAt: a.created_at, checks: a.checks, repairs: a.repairs, fallbacks: a.fallbacks })),
      job: job ? { ...job, events: (await this.q('select text from job_events where job_id = $1 order by id', [job.id])).map(e => e.text) } : null,
      cost: (await this.q('select coalesce(sum(m.cost_usd),0)::float8 as usd, count(*)::int as calls, count(*) filter (where m.cost_usd is null)::int as unpriced from model_calls m join jobs j on j.id = m.job_id where j.project_id = $1', [id]))[0],
      enterprise: p.enterprise, enterprisePlan: { adds: PLANNED, keeps: ['Every screen and its layout', 'Data, roles, permissions, steps and rules from your confirmed spec', 'The same colours'], needs: ['Somewhere to run it: Docker or Kubernetes', 'An email address and password for the first administrator', 'Your real data. Example records are not carried over.'] },
    };
  }

  async create(prompt: string) {
    const [p] = await this.q<{ id: string }>(`insert into projects (name, prompt) values ($1,$2) returning id`, [prompt.slice(0, 60), prompt]); const id = p!.id;
    try { await this.start(id, 'understand', j => this.understand(id, prompt, j)); } catch (e) { await this.q('delete from projects where id = $1', [id]); throw e; }
    return id;
  }
  private async understand(id: string, prompt: string, j: Job) {
    await this.q(`insert into messages (project_id, role, content) select $1, 'user', $2 where not exists (select 1 from messages where project_id = $1 and role = 'user')`, [id, prompt]);
    j.emit('Reading your request'); const a = await assess(j.session, prompt);
    await this.q(`update projects set assessment = $2, stage = $3 where id = $1`, [id, JSON.stringify(a), a.support === 'none' || a.questions.length ? 'questions' : 'spec']);
    await this.say(id, 'assistant', [a.understanding, a.support !== 'full' && a.supportNote, a.support !== 'none' && a.questions.length && 'A few answers would help me get this right.'].filter(Boolean).join('\n\n'));
    if (a.support !== 'none' && !a.questions.length) await this.draft(id, prompt, a, {}, j);
  }
  private async draft(id: string, prompt: string, a: Assessment, answers: Record<string, string>, j: Job) {
    j.emit('Writing the spec'); const spec = await draftSpec(j.session, prompt, a, answers); await this.addSpec(id, spec, 'draft', 'First draft');
    await this.q(`update projects set name = $2, stage = 'spec' where id = $1`, [id, spec.name]); await this.say(id, 'assistant', 'Here is what I understood. Check it, change anything that is wrong, then confirm. Nothing is built until you do.');
  }
  async answer(id: string, answers: Record<string, string>) {
    const p = await this.project(id); if (!p.assessment) throw new HttpError(409, 'The questions are not ready yet'); if (await this.latestSpec(id)) throw new HttpError(409, 'The spec is already written. Send a message to change it.');
    const a = p.assessment; const job = await this.start(id, 'spec', j => this.draft(id, p.prompt, a, answers, j)); await this.q('update projects set answers = $2 where id = $1', [id, JSON.stringify(answers)]);
    const lines = a.questions.map(x => `${x.question}\n${answers[x.id]?.trim() || 'You decide'}`); await this.say(id, 'user', lines.join('\n\n') || 'Go ahead with the nearest version.'); return job;
  }
  /** Runs the step that failed or was stopped once more, with the same input. */
  async retry(id: string) {
    const p = await this.project(id); const [last] = await this.q<{ kind: string; status: string }>('select kind, status from jobs where project_id = $1 order by started_at desc limit 1', [id]);
    if (!last || !['failed', 'stopped'].includes(last.status)) throw new HttpError(409, 'There is nothing to try again');
    if (!p.assessment) return this.start(id, 'understand', j => this.understand(id, p.prompt, j));
    const spec = await this.latestSpec(id); if (!spec) return this.start(id, 'spec', j => this.draft(id, p.prompt, p.assessment!, p.answers ?? {}, j));
    if (last.kind === 'enterprise') return this.upgrade(id);
    if (last.kind === 'build' && spec.status === 'confirmed' && !(await this.latestApp(id))) return this.startBuild(id);
    const [said] = await this.q<{ content: string }>(`select content from messages where project_id = $1 and role = 'user' order by id desc limit 1`, [id]);
    if (last.kind === 'change' && said) return this.message(id, said.content, true);
    throw new HttpError(409, 'Send your change again');
  }

  async saveSpec(id: string, input: unknown) {
    await this.project(id); const r = parseSpec(input); if (!r.ok) throw new HttpError(422, 'The spec has problems', r.errors); if (await this.busy(id)) throw new HttpError(409, 'Wait for the current step to finish');
    const cur = await this.latestSpec(id); if (!cur) throw new HttpError(409, 'There is no spec yet'); const app = await this.latestApp(id);
    if (JSON.stringify(r.spec) === JSON.stringify(cur.spec)) return cur.id;
    return (await this.addSpec(id, r.spec, app ? 'proposed' : 'draft', 'Edited by hand', app ? { edits: cur.status === 'proposed' ? cur.plan?.edits ?? [] : [], accent: cur.status === 'proposed' ? cur.plan?.accent ?? null : null, reply: 'Your edits' } : null)).id;
  }
  private busy = async (id: string) => (await this.q(`select 1 from jobs where project_id = $1 and status = 'running'`, [id])).length > 0;

  async message(id: string, text: string, again = false) {
    await this.project(id); const cur = await this.latestSpec(id); if (!cur) throw new HttpError(409, 'Answer the questions first');
    const job = await this.start(id, 'change', async j => {
      const app = await this.latestApp(id); j.emit('Working out what changes'); const custom = Object.entries(app?.state.pages ?? {}).filter(([, p]) => p.origin === 'model').map(([s]) => s);
      const plan = await planChange(j.session, cur.spec, text, !!app, custom); await this.say(id, 'assistant', plan.reply); if (plan.kind === 'unsupported') return;
      if (!app) { if (plan.spec) await this.addSpec(id, plan.spec, 'draft', text.slice(0, 200)); return; }
      const next = plan.spec ?? cur.spec; const waiting = cur.status === 'proposed'; const p = { edits: [...(waiting ? cur.plan?.edits ?? [] : []), ...plan.edits], accent: plan.accent ?? (waiting ? cur.plan?.accent ?? null : null), reply: plan.reply };
      if (!plan.spec && !p.edits.length && !p.accent) return;
      const live = (await this.specById(app.spec_id)).spec; const row = await this.addSpec(id, next, 'proposed', text.slice(0, 200), p);
      if (waiting || diffSpecs(live, next).destructive.length) { await this.say(id, 'assistant', 'This removes something or adds to a change that is waiting. Look at the differences in the Spec tab, then apply or discard them.'); return; }
      await this.confirmRow(row.id); await this.build(id, row.id, j);
    });
    if (!again) await this.say(id, 'user', text); this.ping(id); return job;
  }
  private confirmRow = (specId: string) => this.q(`update spec_versions set status = 'confirmed', confirmed_at = now() where id = $1 and status in ('draft','proposed')`, [specId]);
  async confirm(id: string, specId: string) {
    await this.project(id); const cur = await this.latestSpec(id); if (cur?.id !== specId) throw new HttpError(409, 'The spec has changed since you opened it. Check the latest version, then confirm.');
    if (await this.busy(id)) throw new HttpError(409, 'Wait for the current step to finish'); await this.confirmRow(specId); this.ping(id);
  }
  async discard(id: string) { await this.project(id); if (await this.busy(id)) throw new HttpError(409, 'Wait for the current step to finish'); await this.q(`update spec_versions set status = 'discarded' where project_id = $1 and status = 'proposed'`, [id]); this.ping(id); }
  async startBuild(id: string) {
    await this.project(id); const cur = await this.latestSpec(id); if (!cur || cur.status !== 'confirmed') throw new HttpError(409, 'Confirm the spec before building');
    return this.start(id, 'build', j => this.build(id, cur.id, j));
  }

  private async build(id: string, specId: string, j: Job) {
    const row = await this.specById(specId); if (row.status !== 'confirmed') throw new HttpError(409, 'Confirm the spec before building');
    const prev = await this.latestApp(id); const work = this.dir(id, 'work');
    try { await this.buildChecked(id, row, prev, work, j); }
    catch (e) { if (prev) await this.q(`update spec_versions set status = 'discarded' where id = $1`, [specId]); throw e; } // the spec must keep matching the app
  }
  private async buildChecked(id: string, row: SpecRow, prev: AppRow | undefined, work: string, j: Job) {
    const r = await buildPrototype({ dir: work, spec: row.spec, session: j.session, emit: j.emit, previous: prev?.state, edits: row.plan?.edits, accent: row.plan?.accent });
    await j.checks(r.checks); if (!r.ok) throw new Error(`The app did not pass its checks${prev ? ', so your last working version is still in place' : ''}.\n\n${r.error}`);
    await this.publish(id, row.id, r.state, prev ? row.note : 'First version', r.checks, r.repairs, r.fallbacks);
    const n = (await this.latestApp(id))!.number; const names = r.fallbacks.map(f => row.spec.screens.find(s => s.id === f)?.name);
    await this.q(`update projects set stage = 'built', name = $2 where id = $1`, [id, row.spec.name]);
    await this.say(id, 'assistant', `Version ${n} is ready and passed its checks.${r.repairs ? ` It needed ${r.repairs} automatic ${r.repairs === 1 ? 'fix' : 'fixes'}.` : ''}${names.length ? ` The custom layout for ${names.join(', ')} kept failing, so it uses the standard layout.` : ''}`);
  }
  /** Moves checked files into the project's repository, commits, and keeps the built preview. */
  private async publish(id: string, specId: string, state: AppState, note: string, checks: CheckResult[], repairs: number, fallbacks: string[]) {
    const repo = this.dir(id, 'prototype'), work = this.dir(id, 'work'); const n = ((await this.latestApp(id))?.number ?? 0) + 1;
    await rm(join(work, 'node_modules'), { force: true, recursive: true, maxRetries: 10, retryDelay: 200 }); await mkdir(this.dir(id, 'previews'), { recursive: true }); await rm(this.previewDir(id, n), { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); await move(join(work, 'dist'), this.previewDir(id, n));
    await mkdir(repo, { recursive: true }); for (const f of await listFiles(repo)) await rm(join(repo, f)); await cp(work, repo, { recursive: true });
    const hash = await commitAll(repo, `Version ${n}: ${note.split('\n')[0]}`); await rm(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    await this.q('insert into app_versions (project_id, number, spec_id, state, commit_hash, note, checks, repairs, fallbacks) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [id, n, specId, JSON.stringify(state), hash, note, JSON.stringify(checks), repairs, JSON.stringify(fallbacks)]);
  }

  /** Restoring adds a new version with the old files and the old spec, so nothing is lost. */
  async restore(id: string, version: number) {
    await this.project(id); const old = (await this.apps(id)).find(a => a.number === version); if (!old) throw new HttpError(404, 'Version not found');
    return this.start(id, 'restore', async j => {
      j.emit(`Restoring version ${version}`); const repo = this.dir(id, 'prototype'); const spec = (await this.specById(old.spec_id)).spec;
      await git(repo, ['rm', '-rq', '--ignore-unmatch', '.']); await git(repo, ['checkout', old.commit_hash, '--', '.']); const hash = await commitAll(repo, `Restore version ${version}`);
      await this.q(`update spec_versions set status = 'discarded' where project_id = $1 and status = 'proposed'`, [id]);
      const s = await this.addSpec(id, spec, 'draft', `Restored from version ${version}`); await this.confirmRow(s.id); const n = (await this.latestApp(id))!.number + 1; await cp(this.previewDir(id, version), this.previewDir(id, n), { recursive: true });
      await this.q('insert into app_versions (project_id, number, spec_id, state, commit_hash, note, checks, repairs, fallbacks) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [id, n, s.id, JSON.stringify(old.state), hash, `Restored version ${version}`, JSON.stringify(old.checks), old.repairs, JSON.stringify(old.fallbacks)]);
      await this.q('update projects set name = $2 where id = $1', [id, spec.name]); await this.say(id, 'assistant', `Version ${version} is back, as version ${n}. Its spec came back with it.`);
    });
  }

  private source(id: string, which: string) { if (which !== 'prototype' && which !== 'enterprise') throw new HttpError(404, 'Not found'); return this.dir(id, which); }
  async files(id: string, which: string) { await this.project(id); return (await listFiles(this.source(id, which)).catch(() => [])).filter(f => !f.endsWith('package-lock.json')); }
  async file(id: string, which: string, path: string) { if (!(await this.files(id, which)).includes(path)) throw new HttpError(404, 'File not found'); return readText(this.source(id, which), path); }

  async upgrade(id: string) {
    const p = await this.project(id); const app = await this.latestApp(id); if (!app) throw new HttpError(409, 'Build a working prototype first');
    return this.start(id, 'enterprise', async j => {
      const spec = (await this.specById(app.spec_id)).spec; const dir = this.dir(id, 'enterprise-work'), to = this.dir(id, 'enterprise');
      j.emit('Writing the production application'); await generateEnterprise(dir, spec, app.state);
      const readiness = await verifyEnterprise(dir, spec.name, { adminUrl: this.o.adminUrl, signal: j.session.signal, emit: j.emit }); j.session.signal?.throwIfAborted(); await writeReadiness(dir, readiness);
      for (const d of ['api', 'web', 'e2e']) { await rm(join(dir, d, 'node_modules'), { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); await rm(join(dir, d, 'dist'), { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
      if (p.enterprise) await move(join(to, '.git'), join(dir, '.git')).catch(() => {}); // keep earlier history
      await rm(to, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); await move(dir, to); await commitAll(to, `${spec.name}, from prototype version ${app.number}`);
      const failed = readiness.requirements.filter(r => r.status === 'failed'), not = readiness.requirements.filter(r => r.status === 'not_run');
      await this.q('update projects set enterprise = $2 where id = $1', [id, JSON.stringify({ fromVersion: app.number, ok: !failed.length, readiness } satisfies Enterprise)]);
      await this.say(id, 'assistant', failed.length ? `The production application was generated, but ${failed.length} of ${readiness.requirements.length} requirements failed: ${failed.map(f => f.name).join(', ')}. Do not deploy it yet. The report has the details.` : `The production application is ready to download. ${readiness.requirements.length - not.length} of ${readiness.requirements.length} requirements passed.${not.length ? ` Not checked on this computer: ${not.map(n => n.name).join(', ')}.` : ''}`);
    });
  }
  async download(id: string, which: string) { const p = await this.project(id); const dir = this.source(id, which); if (!(await this.files(id, which)).length) throw new HttpError(404, 'Nothing to download yet'); const name = `${p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'app'}${which === 'prototype' ? '-prototype' : ''}`; return { name: `${name}.zip`, data: await zipProject(dir, name) }; }
  async push(id: string, url: string, token: string) { const p = await this.project(id); if (!p.enterprise) throw new HttpError(409, 'Upgrade to enterprise first'); if (await this.busy(id)) throw new HttpError(409, 'Wait for the current step to finish'); try { await pushProject(this.dir(id, 'enterprise'), url, token); } catch (e) { throw new HttpError(422, e instanceof Error ? e.message : 'The push failed'); } }
}
