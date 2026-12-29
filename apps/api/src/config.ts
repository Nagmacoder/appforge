import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ROOT } from '@appforge/generator-prototype';
import { AnthropicProvider, ScriptedProvider, type Provider } from '@appforge/llm';

export interface Config { port: number; previewPort: number; pgPort: number; dataDir: string; databaseUrl?: string; maxCostUsd: number; provider: string; strong: string; fast: string; apiKey: string }
export function readConfig(): Config {
  const file = join(ROOT, '.env'); if (existsSync(file)) process.loadEnvFile(file); const e = process.env;
  const num = (k: string, d: number) => { const v = e[k] ? Number(e[k]) : d; if (!Number.isFinite(v) || v <= 0) throw new Error(`${k} must be a positive number`); return v; };
  return { port: num('APPFORGE_PORT', 4000), previewPort: num('APPFORGE_PREVIEW_PORT', 4100), pgPort: num('APPFORGE_PG_PORT', 54329), dataDir: resolve(e.APPFORGE_DATA_DIR || join(ROOT, 'data')), databaseUrl: e.DATABASE_URL || undefined, maxCostUsd: num('APPFORGE_MAX_JOB_COST_USD', 5), provider: e.APPFORGE_PROVIDER || 'anthropic', strong: e.APPFORGE_STRONG_MODEL || 'claude-opus-5-6', fast: e.APPFORGE_FAST_MODEL || 'claude-haiku-5-5', apiKey: e.ANTHROPIC_API_KEY || '' };
}
export async function makeProvider(c: Config): Promise<Provider> {
  if (c.provider === 'scripted') { const { scriptedAnswer } = await import('../../../fixtures/leave'); return new ScriptedProvider(scriptedAnswer); }
  if (c.provider !== 'anthropic') throw new Error(`Unknown APPFORGE_PROVIDER "${c.provider}"`);
  return new AnthropicProvider(c.apiKey, { strong: c.strong, fast: c.fast });
}
