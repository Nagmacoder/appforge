import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AppSpec } from '@appforge/spec';
import { BudgetError, type Session } from '@appforge/llm';
import { createPage, editPage, planDesign, repairPage } from './ai';
import { runChecks, type CheckResult } from './checks';
import { coreFiles, pagePath, seedFile, standardPage } from './core';
import { copyTemplate, linkModules, writeFiles, type Files } from './files';
import type { SeedHints } from './seed';

export const MAX_REPAIRS = 3;
export interface PageRecord { origin: 'standard' | 'model' | 'fallback'; code: string }
/** Everything needed to rebuild a version. Stored with it. */
export interface AppState { accent: string; seed: SeedHints; pages: Record<string, PageRecord> }
export interface BuildResult { ok: boolean; state: AppState; checks: CheckResult[]; repairs: number; fallbacks: string[]; error?: string }
export type Emit = (text: string) => void;

export async function assemble(dir: string, spec: AppSpec, state: AppState) {
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); await mkdir(dir, { recursive: true });
  await copyTemplate('web', dir); await copyTemplate('prototype-overlay', dir); await copyTemplate('shared', join(dir, 'src/lib'));
  const pages: Files = Object.fromEntries(Object.entries(state.pages).map(([s, p]) => [pagePath(s), p.code]));
  await writeFiles(dir, { ...coreFiles(spec, state), 'src/generated/seed.ts': seedFile(spec, state.seed), ...pages });
  await writeFile(join(dir, 'appforge.json'), JSON.stringify({ spec, accent: state.accent, seed: state.seed, pages: Object.fromEntries(Object.entries(state.pages).map(([k, v]) => [k, v.origin])) }, null, 2) + '\n');
  await writeFile(join(dir, '.gitignore'), 'node_modules\ndist\n');
  await writeFile(join(dir, 'README.md'), `# ${spec.name} (prototype)\n\n${spec.summary}\n\nRun it with Node 22 or later:\n\n\`\`\`\nnpm ci\nnpm run dev\n\`\`\`\n\nSign-in is simulated and data is kept in memory, so it resets on reload. This is not a production application.\n`);
  await linkModules('web', dir);
}

async function inParallel<T>(items: T[], limit: number, f: (t: T) => Promise<void>) {
  const queue = [...items]; await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => { for (let x = queue.shift(); x !== undefined; x = queue.shift()) await f(x); }));
}

export interface BuildInput { dir: string; spec: AppSpec; session: Session; emit: Emit; previous?: AppState; accent?: string | null; edits?: { screen: string; instruction: string }[] }

export async function buildPrototype(o: BuildInput): Promise<BuildResult> {
  const { spec, session, emit, previous } = o;
  const std = (screen: string): PageRecord => ({ origin: 'standard', code: standardPage(spec, screen) });
  const state: AppState = { accent: o.accent ?? previous?.accent ?? '#1d4ed8', seed: previous?.seed ?? {}, pages: {} };
  let modelWork: { screen: string; write: () => Promise<string> }[] = [];

  if (!previous) {
    emit('Planning screens and example data');
    const d = await planDesign(session, spec);
    state.accent = d.accent; state.seed = Object.fromEntries(d.seed.map(x => [x.entity, x.records]));
    for (const s of spec.screens) state.pages[s.id] = std(s.id);
    modelWork = d.custom.map(c => ({ screen: c.screen, write: () => createPage(session, spec, pagePath(c.screen), c.screen, c.brief, standardPage(spec, c.screen)) }));
  } else {
    // Pages the model wrote are kept as they are. Standard pages follow the spec.
    for (const s of spec.screens) { const p = previous.pages[s.id]; state.pages[s.id] = p?.origin === 'model' ? p : std(s.id); }
    modelWork = (o.edits ?? []).filter(e => state.pages[e.screen]).map(e => ({ screen: e.screen, write: () => editPage(session, spec, pagePath(e.screen), state.pages[e.screen]!.code, e.instruction) }));
  }
  const fallbacks: string[] = [];
  const nameOf = (id: string) => spec.screens.find(s => s.id === id)?.name ?? id;
  await inParallel(modelWork, 3, async w => {
    emit(`${previous ? 'Editing' : 'Writing'} ${nameOf(w.screen)}`);
    state.pages[w.screen] = { origin: 'model', code: await w.write() };
  });

  const byModel = () => Object.entries(state.pages).filter(([, p]) => p.origin === 'model').map(([s]) => s);
  let checks: CheckResult[] = [], repairs = 0;
  for (;;) {
    session.signal?.throwIfAborted();
    emit('Putting the app together'); await assemble(o.dir, spec, state);
    checks = await runChecks(o.dir, spec, { modelFiles: byModel().map(pagePath), signal: session.signal, onStart: n => emit(`Checking: ${n.toLowerCase()}`) });
    const problems = checks.flatMap(c => c.problems);
    if (!problems.length) return { ok: true, state, checks, repairs, fallbacks };

    // Only pages the model wrote can be repaired. A fault anywhere else is ours.
    const guilty = new Map<string, string[]>(); const files = new Map(byModel().map(s => [pagePath(s), s]));
    for (const p of problems) { const s = (p.file && files.get(p.file)) || (p.screen && files.has(pagePath(p.screen)) ? p.screen : undefined); if (s) guilty.set(s, [...(guilty.get(s) ?? []), p.text]); }
    const fail = (error: string): BuildResult => ({ ok: false, state, checks, repairs, fallbacks, error });
    if (!guilty.size) return fail(problems.slice(0, 5).map(p => p.text).join('\n'));

    if (repairs < MAX_REPAIRS) {
      repairs++; emit(`Fixing ${[...guilty.keys()].map(nameOf).join(', ')} (attempt ${repairs} of ${MAX_REPAIRS})`);
      try {
        await inParallel([...guilty], 3, async ([s, errs]) => { state.pages[s] = { origin: 'model', code: await repairPage(session, spec, pagePath(s), state.pages[s]!.code, errs.join('\n')) }; });
        continue;
      } catch (e) { if (e instanceof BudgetError || session.signal?.aborted) throw e; repairs = MAX_REPAIRS; }
    }
    // A failed edit must not silently undo a page the user already had.
    if (previous) return fail(`Could not make this change work after ${MAX_REPAIRS} attempts:\n${problems.slice(0, 5).map(p => p.text).join('\n')}`);
    for (const s of guilty.keys()) { emit(`${nameOf(s)}: custom page kept failing, using the standard page`); fallbacks.push(s); state.pages[s] = { ...std(s), origin: 'fallback' }; }
  }
}
