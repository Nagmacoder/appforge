import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';

export type Tier = 'strong' | 'fast';
export interface Turn { role: 'user' | 'assistant'; content: string }
export interface RawRequest {
  task: string; tier: Tier; system: string; turns: Turn[];
  tool: { name: string; description: string; schema: Record<string, unknown> };
  maxTokens: number; signal?: AbortSignal;
  /** Tells the user about a delay, such as a busy service. */
  notice?: (text: string) => void;
}
export interface Usage { model: string; input: number; output: number; cacheRead: number; cacheWrite: number }
export interface RawResult { input: unknown; text: string; stop: string | null; usage: Usage }
export interface Provider { readonly name: string; call(r: RawRequest): Promise<RawResult> }

/** US dollars per million tokens, from platform.claude.com/docs/en/about-claude/pricing, read 30 Dec 2026. */
interface Price { input: number; output: number; read: number; write: number }
export const PRICES: Record<string, Price & { long?: { over: number } & Price }> = {
  'claude-opus-5-6': { input: 4, output: 20, read: 0.2, write: 5 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, read: 0.01, write: 0.125, long: { over: 100_000, input: 0.5, output: 2.5, read: 0.05, write: 0.625 } },
};
/** Null when the model's price is not known. Never guess a price. */
export function costOf(u: Usage): number | null {
  const base = PRICES[u.model]; if (!base) return null;
  const p = base.long && u.input + u.cacheRead + u.cacheWrite > base.long.over ? base.long : base;
  return (u.input * p.input + u.output * p.output + u.cacheRead * p.read + u.cacheWrite * p.write) / 1e6;
}

export class AnthropicProvider implements Provider {
  readonly name = 'anthropic';
  private client: Anthropic;
  constructor(apiKey: string, private models: Record<Tier, string>) {
    if (!apiKey) throw new LlmError('No model API key. Add ANTHROPIC_API_KEY to the .env file and restart.');
    this.client = new Anthropic({ apiKey, baseURL: 'https://api.anthropic.com', maxRetries: 3, timeout: 600_000 });
  }
  async call(r: RawRequest): Promise<RawResult> {
    // tool_choice stays "auto": Opus 5.6 returns a 400 for forced tool use. generate() retries if no tool is called.
    const m = await this.client.messages.stream({
      model: this.models[r.tier], max_tokens: r.maxTokens,
      system: [{ type: 'text', text: r.system, cache_control: { type: 'ephemeral' } }],
      messages: r.turns,
      tools: [{ name: r.tool.name, description: r.tool.description, input_schema: r.tool.schema as Anthropic.Tool.InputSchema }],
      tool_choice: { type: 'auto' },
    }, { signal: r.signal }).finalMessage();
    const use = m.content.find(b => b.type === 'tool_use');
    return {
      input: use && 'input' in use ? use.input : undefined,
      text: m.content.map(b => (b.type === 'text' ? b.text : '')).join(''),
      stop: m.stop_reason,
      usage: { model: this.models[r.tier], input: m.usage.input_tokens, output: m.usage.output_tokens, cacheRead: m.usage.cache_read_input_tokens ?? 0, cacheWrite: m.usage.cache_creation_input_tokens ?? 0 },
    };
  }
}

/** Finds the JSON object in a reply, even when a model wraps it in a code block or adds a sentence. */
export function readJson(text: string): unknown {
  const a = text.indexOf('{'), b = text.lastIndexOf('}'); if (a < 0 || b < a) return undefined;
  try { return JSON.parse(text.slice(a, b + 1)); } catch { return undefined; }
}

/** Any service that accepts OpenAI's chat format: OpenAI, Gemini, a local model and others. Asks for JSON, which more of them support than tools. */
export class OpenAiCompatibleProvider implements Provider {
  readonly name = 'openai'; private next = 0; private url: string; private busyUntil = new Map<string, number>();
  constructor(private o: { apiKey: string; baseUrl: string; models: Record<Tier, string>; fallbacks?: string[]; perMinute?: number; wait?: (ms: number, s?: AbortSignal) => Promise<void> }) {
    const u = new URL(o.baseUrl); const local = ['localhost', '127.0.0.1'].includes(u.hostname);
    if (u.protocol !== 'https:' && !local) throw new LlmError('OPENAI_BASE_URL must start with https://');
    if (!o.apiKey && !local) throw new LlmError('No model API key. Add OPENAI_API_KEY to the .env file and restart.');
    this.url = `${o.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  }
  private async pause(ms: number, signal?: AbortSignal): Promise<void> {
    if (ms <= 0) return; if (this.o.wait) return this.o.wait(ms, signal);
    await new Promise<void>((ok, no) => { const stop = () => { clearTimeout(t); no(signal!.reason); }; const t = setTimeout(() => { signal?.removeEventListener('abort', stop); ok(); }, ms); signal?.addEventListener('abort', stop, { once: true }); });
  }
  async call(r: RawRequest): Promise<RawResult> {
    const openai = new URL(this.url).hostname === 'api.openai.com';
    const system = `${r.system}\n\nThere are no tools here. Where you are asked to call the ${r.tool.name} tool, reply instead with one JSON object and nothing else. It must match this JSON schema:\n${JSON.stringify(r.tool.schema)}`;
    const main = this.o.models[r.tier]; let models = [...new Set([main, ...(this.o.fallbacks ?? [])])]; const usedUp = new Set<string>();
    const rounds = models.length > 1 ? 4 : 5; let last = '';
    for (let round = 0; round < rounds; round++) {
      // Prefer models that were not busy a moment ago.
      const now = Date.now(); const order = [...models].sort((a, b) => Number((this.busyUntil.get(a) ?? 0) > now) - Number((this.busyUntil.get(b) ?? 0) > now)); let hold = 0;
      for (const model of order) {
        const body = JSON.stringify({ model, messages: [{ role: 'system', content: system }, ...r.turns], response_format: { type: 'json_object' }, [openai ? 'max_completion_tokens' : 'max_tokens']: r.maxTokens });
        if (this.o.perMinute) { const t = Date.now(); const at = Math.max(t, this.next); this.next = at + 60_000 / this.o.perMinute; await this.pause(at - t, r.signal); }
        let res: Response;
        try { res = await fetch(this.url, { method: 'POST', headers: { 'content-type': 'application/json', ...(this.o.apiKey && { authorization: `Bearer ${this.o.apiKey}` }) }, body, redirect: 'error', signal: AbortSignal.any([AbortSignal.timeout(300_000), ...(r.signal ? [r.signal] : [])]) }); }
        catch (e) { r.signal?.throwIfAborted(); last = `${model} did not answer (${e instanceof Error ? e.message : e})`; this.busyUntil.set(model, Date.now() + 120_000); r.notice?.(`${model} is not answering, trying again`); continue; }
        if (res.ok) return this.read(await res.json(), model);
        const text = (await res.text()).slice(0, 600); last = `${model}: ${res.status} ${text}`;
        if (res.status === 401 || res.status === 403) throw new LlmError(`The key was refused (${res.status}). Check it in the .env file, then restart. ${text}`);
        if (res.status === 429 && /insufficient_quota|per ?day/i.test(text)) { usedUp.add(model); r.notice?.(`Today's limit for ${model} is used up`); }
        else if (res.status === 429 || res.status >= 500) { this.busyUntil.set(model, Date.now() + 120_000); const after = Number(res.headers.get('retry-after')); if (after > 0 && after <= 120) hold = Math.max(hold, after * 1000); r.notice?.(`${model} is busy${order.at(-1) === model ? '' : ', trying another model'}`); }
        else if (res.status === 404 && model !== main) usedUp.add(model);
        else throw new LlmError(res.status === 404 ? `The model "${model}" was not found. Check APPFORGE_STRONG_MODEL in the .env file.` : `The model service refused the request. (${res.status}) ${text}`);
      }
      models = models.filter(m => !usedUp.has(m));
      if (!models.length) throw new LlmError("Today's free limit or your credit is used up. Nothing is lost. Try again after it resets, or use another model or plan.");
      if (round < rounds - 1) { const ms = hold || [10_000, 25_000, 45_000, 60_000][round]!; r.notice?.(`Waiting ${Math.round(ms / 1000)} seconds before trying again`); await this.pause(ms, r.signal); }
    }
    throw new BusyError(`The AI service is overloaded right now. Nothing is lost. Wait a few minutes, then click Try again.\n\nDetails: ${last.replace(/\s+/g, ' ').slice(0, 220)}`);
  }
  private read(j: { choices?: { message?: { content?: string | null; refusal?: string | null }; finish_reason?: string }[]; usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } } }, model: string): RawResult {
    const c = j.choices?.[0]; const text = c?.message?.content ?? ''; const cached = j.usage?.prompt_tokens_details?.cached_tokens ?? 0;
    return { input: readJson(text), text, stop: c?.message?.refusal || c?.finish_reason === 'content_filter' ? 'refusal' : c?.finish_reason === 'length' ? 'max_tokens' : c?.finish_reason ?? null,
      usage: { model, input: (j.usage?.prompt_tokens ?? 0) - cached, output: j.usage?.completion_tokens ?? 0, cacheRead: cached, cacheWrite: 0 } };
  }
}

export class LlmError extends Error {}
export class BudgetError extends LlmError {}
export class BusyError extends LlmError {}

export interface CallRecord extends Usage { provider: string; task: string; attempt: number; costUsd: number | null; ms: number; ok: boolean; error?: string }

/** One per job. Tracks spending and stops at the limit. */
export const MAX_UNPRICED_CALLS = 40;
export class Session {
  spent = 0; private unpriced = 0; notice?: (text: string) => void;
  constructor(private provider: Provider, private limitUsd: number, private onCall: (c: CallRecord) => Promise<void> | void, readonly signal?: AbortSignal) {}

  /** Ask for structured output. Schema and extra checks are sent back to the model as corrections. */
  async generate<T>(o: {
    task: string; tier?: Tier; system: string; prompt: string; schema: z.ZodType<T>; describe: string;
    check?: (v: T) => string[]; attempts?: number; maxTokens?: number;
  }): Promise<T> {
    const turns: Turn[] = [{ role: 'user', content: `${o.prompt}\n\nGive your answer only by calling the submit tool, once.` }];
    const schema = z.toJSONSchema(o.schema, { io: 'input' }) as Record<string, unknown>;
    delete schema.$schema;
    let problems: string[] = [];
    for (let attempt = 1; attempt <= (o.attempts ?? 3); attempt++) {
      this.signal?.throwIfAborted();
      if (this.spent >= this.limitUsd) throw new BudgetError(`Stopped: this step reached its cost limit of $${this.limitUsd}.`);
      if (this.unpriced >= MAX_UNPRICED_CALLS) throw new BudgetError(`Stopped after ${MAX_UNPRICED_CALLS} model calls. The price of this model is not known, so calls are limited instead of cost.`);
      const t0 = Date.now();
      const r = await this.provider.call({ task: o.task, tier: o.tier ?? 'strong', system: o.system, turns, maxTokens: o.maxTokens ?? 32_000, signal: this.signal, notice: this.notice,
        tool: { name: 'submit', description: o.describe, schema } });
      const cost = costOf(r.usage); this.spent += cost ?? 0; if (cost === null) this.unpriced++;
      const parsed = o.schema.safeParse(r.input);
      problems = r.stop === 'refusal' ? ['The model declined this request.']
        : r.stop === 'max_tokens' ? ['The answer was cut off. Give a shorter one.']
        : r.input === undefined ? ['You did not call the submit tool.']
        : !parsed.success ? parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`)
        : (o.check?.(parsed.data) ?? []);
      await this.onCall({ provider: this.provider.name, task: o.task, attempt, ...r.usage, costUsd: cost, ms: Date.now() - t0, ok: !problems.length, error: problems.join('\n') || undefined });
      if (!problems.length && parsed.success) return parsed.data;
      if (r.stop === 'refusal') break;
      turns.push({ role: 'assistant', content: r.input === undefined ? r.text || '(no answer)' : JSON.stringify(r.input) },
        { role: 'user', content: `That answer has problems:\n${problems.slice(0, 40).map(p => `- ${p}`).join('\n')}\n\nCall the submit tool again with a complete, corrected answer.` });
    }
    throw new LlmError(`The model could not produce a valid ${o.task} answer. Last problems: ${problems.slice(0, 5).join('; ')}`);
  }
}

/** Test double. Its answers are written by hand and are not real model output. */
export class ScriptedProvider implements Provider {
  readonly name = 'scripted';
  constructor(private answer: (r: RawRequest) => unknown) {}
  async call(r: RawRequest): Promise<RawResult> {
    return { input: structuredClone(this.answer(r)), text: '', stop: 'tool_use', usage: { model: 'scripted', input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } };
  }
}
