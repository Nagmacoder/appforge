import type { AppSpec, Assessment, SpecDiff } from '@appforge/spec';

export interface Check { name: string; status: 'passed' | 'failed' | 'not_run'; detail: string; notes: string[] }
export interface Evidence { id: string; name: string; status: Check['status']; summary: string; command: string; log: string }
export interface State {
  project: { id: string; name: string; prompt: string; stage: string; assessment: Assessment | null; answers: Record<string, string> | null };
  messages: { id: string; role: 'user' | 'assistant' | 'error'; content: string }[];
  spec: { id: string; number: number; spec: AppSpec; status: 'draft' | 'proposed' | 'confirmed'; note: string; diff: SpecDiff | null } | null;
  versions: { number: number; note: string; createdAt: string; checks: Check[]; repairs: number; fallbacks: string[] }[];
  job: { id: string; kind: string; status: 'running' | 'done' | 'failed' | 'stopped'; error: string | null; checks: Check[] | null; cost_usd: number; started_at: string; events: string[] } | null;
  cost: { usd: number; calls: number; unpriced: number };
  enterprise: { fromVersion: number; ok: boolean; readiness: { requirements: { name: string; status: Check['status']; checks: string[]; note: string }[]; evidence: Evidence[]; needsPeople: string[] } } | null;
  enterprisePlan: { adds: string[]; keeps: string[]; needs: string[] };
}
export interface Info { provider: string; model: string; ready: boolean; previewPort: number }
export interface ProjectRow { id: string; name: string; stage: string; created_at: string; version: number | null }

export class ApiError extends Error { constructor(m: string, public details: string[] = []) { super(m); } }
export async function api<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let r: Response;
  try { r = await fetch(`/api/${path}`, { method, headers: method === 'GET' ? {} : { 'content-type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) }); } catch { throw new ApiError('AppForge is not answering. Check that it is still running in your terminal.'); }
  if (r.status === 204) return undefined as T; const j = await r.json().catch(() => null) as { error?: string; details?: string[] } | null;
  if (!r.ok) throw new ApiError(j?.error ?? 'Something went wrong', j?.details); return j as T;
}
export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
