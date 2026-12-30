import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ROOT } from '@appforge/generator-prototype';
import { AnthropicProvider, OpenAiCompatibleProvider, PRICES, ScriptedProvider, type Provider } from '@appforge/llm';

export interface Config { port: number; previewPort: number; pgPort: number; dataDir: string; databaseUrl?: string; maxCostUsd: number; provider: string; strong: string; fast: string; apiKey: string; baseUrl: string; fallbacks: string[]; perMinute?: number }
export function readConfig(): Config {
  const file = join(ROOT, '.env'); if (existsSync(file)) process.loadEnvFile(file); const e = process.env;
  const num = (k: string, d: number) => { const v = e[k] ? Number(e[k]) : d; if (!Number.isFinite(v) || v <= 0) throw new Error(`${k} must be a positive number`); return v; };
  const provider = e.APPFORGE_PROVIDER || 'anthropic', openai = provider === 'openai'; const strong = e.APPFORGE_STRONG_MODEL || 'claude-opus-5-6', fast = e.APPFORGE_FAST_MODEL || (openai ? strong : 'claude-haiku-5-5');
  if (openai && /^claude/.test(strong)) throw new Error('Set APPFORGE_STRONG_MODEL in .env to a model from your chosen service');
  if (e.APPFORGE_PRICE_INPUT && e.APPFORGE_PRICE_OUTPUT) { const [input, output] = [Number(e.APPFORGE_PRICE_INPUT), Number(e.APPFORGE_PRICE_OUTPUT)]; if (!(input >= 0 && output >= 0)) throw new Error('APPFORGE_PRICE_INPUT and APPFORGE_PRICE_OUTPUT must be numbers'); PRICES[strong] = { input, output, read: input, write: input }; }
  return { port: num('APPFORGE_PORT', 4000), previewPort: num('APPFORGE_PREVIEW_PORT', 4100), pgPort: num('APPFORGE_PG_PORT', 54329), dataDir: resolve(e.APPFORGE_DATA_DIR || join(ROOT, 'data')), databaseUrl: e.DATABASE_URL || undefined, maxCostUsd: num('APPFORGE_MAX_JOB_COST_USD', 5), provider, strong, fast, apiKey: (openai ? e.OPENAI_API_KEY : e.ANTHROPIC_API_KEY) || '', baseUrl: e.OPENAI_BASE_URL || 'https://api.openai.com/v1', fallbacks: (e.APPFORGE_FALLBACK_MODELS ?? (/^gemini/.test(strong) ? 'gemini-3.6-flash,gemini-3.1-flash-lite' : '')).split(',').map(x => x.trim()).filter(Boolean), perMinute: e.APPFORGE_REQUESTS_PER_MINUTE ? num('APPFORGE_REQUESTS_PER_MINUTE', 5) : undefined };
}
let shared: Provider | undefined; // one instance, so the requests-per-minute limit covers every project
export async function makeProvider(c: Config): Promise<Provider> {
  if (c.provider === 'scripted') { const { scriptedAnswer } = await import('../../../fixtures/leave'); return new ScriptedProvider(scriptedAnswer); }
  if (c.provider === 'openai') return shared ??= new OpenAiCompatibleProvider({ apiKey: c.apiKey, baseUrl: c.baseUrl, models: { strong: c.strong, fast: c.fast }, fallbacks: c.fallbacks, perMinute: c.perMinute });
  if (c.provider !== 'anthropic') throw new Error(`Unknown APPFORGE_PROVIDER "${c.provider}"`);
  return new AnthropicProvider(c.apiKey, { strong: c.strong, fast: c.fast });
}
