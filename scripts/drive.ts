import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { makeProvider, readConfig } from '../apps/api/src/config';
import { openDatabase } from '../apps/api/src/db';
import { Service } from '../apps/api/src/service';

/** Runs the tool without its interface. Stop the tool first, because both use the same database. */
export async function openTool() {
  const c = readConfig(); await mkdir(c.dataDir, { recursive: true }); const db = await openDatabase({ url: c.databaseUrl, dataDir: c.dataDir, port: c.pgPort });
  const service = new Service({ pool: db.pool, adminUrl: db.adminUrl, dataDir: c.dataDir, provider: () => makeProvider(c), maxCostUsd: c.maxCostUsd }); await service.recover();
  return { c, service, dir: (id: string, which: string) => join(c.dataDir, 'projects', id, which), close: db.stop };
}
export type Tool = Awaited<ReturnType<typeof openTool>>;

async function step(t: Tool, id: string) { await t.service.settled(id); const s = await t.service.state(id); if (s.job?.status !== 'done') throw new Error(`${s.job?.kind}: ${s.job?.error}`); return s; }
/** Prompt, answers, confirmation, build, follow-ups. Questions get their first suggested answer unless told otherwise. */
export async function drive(t: Tool, o: { prompt: string; followUps?: string[]; upgrade?: boolean; onProject?: (id: string) => void }) {
  const id = await t.service.create(o.prompt); o.onProject?.(id); let s = await step(t, id);
  if (!s.spec) { await t.service.answer(id, Object.fromEntries((s.project.assessment?.questions ?? []).map(q => [q.id, q.options[0]!]))); s = await step(t, id); }
  await t.service.confirm(id, s.spec!.id); await t.service.startBuild(id); s = await step(t, id);
  for (const f of o.followUps ?? []) { await t.service.message(id, f); s = await step(t, id); if (s.spec!.status === 'proposed') { await t.service.confirm(id, s.spec!.id); await t.service.startBuild(id); s = await step(t, id); } }
  if (o.upgrade) { await t.service.upgrade(id); s = await step(t, id); }
  return { id, state: s };
}
export const DEMO = { prompt: 'We need an app for employees to request leave and managers to approve it.', followUp: 'Add a leave balance for each employee, and stop requests that exceed it.' };
