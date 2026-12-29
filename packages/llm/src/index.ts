import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';

export type Tier = 'strong' | 'fast';
export interface Turn { role: 'user' | 'assistant'; content: string }
export interface RawRequest {
  task: string; tier: Tier; system: string; turns: Turn[];
  tool: { name: string; description: string; schema: Record<string, unknown> };
  maxTokens: number; signal?: AbortSignal;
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

export class LlmError extends Error {}
export class BudgetError extends LlmError {}

export interface CallRecord extends Usage { provider: string; task: string; attempt: number; costUsd: number | null; ms: number; ok: boolean; error?: string }

/** One per job. Tracks spending and stops at the limit. */
export class Session {
  spent = 0;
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
      const t0 = Date.now();
      const r = await this.provider.call({ task: o.task, tier: o.tier ?? 'strong', system: o.system, turns, maxTokens: o.maxTokens ?? 32_000, signal: this.signal,
        tool: { name: 'submit', description: o.describe, schema } });
      const cost = costOf(r.usage); this.spent += cost ?? 0;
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
