import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { MAX_UNPRICED_CALLS, OpenAiCompatibleProvider, readJson, AnthropicProvider, costOf, Session, type CallRecord, type Provider, type RawRequest } from '../src/index';

const schema = z.object({ n: z.number() }); const use = { model: 'claude-opus-5-6', input: 1000, output: 1000, cacheRead: 0, cacheWrite: 0 };
const queue = (answers: unknown[], seen: RawRequest[] = []): Provider => ({ name: 'q', call: async r => { seen.push(structuredClone({ ...r, signal: undefined })); return { input: answers.shift(), text: 'hm', stop: 'tool_use', usage: use }; } });
const ask = (s: Session, check?: (v: { n: number }) => string[]) => s.generate({ task: 't', system: 's', prompt: 'p', schema, describe: 'd', check });
describe('structured answers', () => {
  it('sends problems back and accepts the corrected answer', async () => {
    const seen: RawRequest[] = [], calls: CallRecord[] = []; const s = new Session(queue([undefined, { n: 'x' }, { n: 5 }], seen), 9, c => { calls.push(c); });
    expect(await ask(s)).toEqual({ n: 5 }); expect(calls.map(c => c.ok)).toEqual([false, false, true]); expect(seen[1]!.turns.at(-1)!.content).toContain('did not call'); expect(seen[2]!.turns.at(-1)!.content).toContain('n:');
  });
  it('gives up after three attempts', async () => { await expect(ask(new Session(queue([{ n: 1 }, { n: 1 }, { n: 1 }]), 9, () => {}), () => ['no'])).rejects.toThrow(/could not produce/); });
  it('stops at the cost limit', async () => { const seen: RawRequest[] = []; await expect(ask(new Session(queue([{}, {}, {}], seen), 0.02, () => {}))).rejects.toThrow(/cost limit/); expect(seen).toHaveLength(1); });
  it('stops when asked', async () => { const a = new AbortController(); a.abort(); await expect(ask(new Session(queue([{ n: 1 }]), 9, () => {}, a.signal))).rejects.toThrow(); });
});
describe('cost', () => {
  it('uses published prices', () => { expect(costOf(use)).toBeCloseTo(0.024); });
  it('charges long Haiku prompts at the higher price', () => { expect(costOf({ ...use, model: 'claude-haiku-5-5', input: 200_000, output: 0 })).toBeCloseTo(0.1); expect(costOf({ ...use, model: 'claude-haiku-5-5', input: 50_000, output: 0 })).toBeCloseTo(0.005); });
  it('does not guess an unknown price', () => { expect(costOf({ ...use, model: 'other' })).toBeNull(); });
});
describe('Anthropic connection', () => {
  // A stand-in for the network. It checks what is sent and that a streamed reply is read correctly; it is not a live test.
  it('sends a valid request and reads the streamed tool call', async () => {
    let sent: any, headers: Headers | undefined; const real = globalThis.fetch;
    const events = [['message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 12, output_tokens: 1 } } }], ['content_block_start', { index: 0, content_block: { type: 'tool_use', id: 't', name: 'submit', input: {} } }], ['content_block_delta', { index: 0, delta: { type: 'input_json_delta', partial_json: '{"n":' } }], ['content_block_delta', { index: 0, delta: { type: 'input_json_delta', partial_json: '7}' } }], ['content_block_stop', { index: 0 }], ['message_delta', { delta: { stop_reason: 'tool_use', stop_sequence: null }, usage: { output_tokens: 9 } }], ['message_stop', {}]] as const;
    globalThis.fetch = (async (_u: string, i: RequestInit) => { sent = JSON.parse(String(i.body)); headers = new Headers(i.headers); return new Response(events.map(([t, d]) => `event: ${t}\ndata: ${JSON.stringify({ type: t, ...d })}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } }); }) as typeof fetch;
    try {
      const calls: CallRecord[] = []; const s = new Session(new AnthropicProvider('key-for-test', { strong: 'claude-opus-5-6', fast: 'claude-haiku-5-5' }), 9, c => { calls.push(c); }); expect(await ask(s)).toEqual({ n: 7 });
      expect(sent).toMatchObject({ model: 'claude-opus-5-6', stream: true, tool_choice: { type: 'auto' }, tools: [{ name: 'submit', input_schema: { type: 'object' } }] }); expect(headers!.get('authorization')).toBe('Bearer key-for-test'); expect(calls[0]).toMatchObject({ input: 12, output: 9, ok: true });
    } finally { globalThis.fetch = real; }
  });
  it('explains a missing key', () => { expect(() => new AnthropicProvider('', { strong: 'a', fast: 'b' })).toThrow(/ANTHROPIC_API_KEY/); });
});

describe('OpenAI-format connection', () => {
  const reply = (content: string, finish_reason = 'stop') => new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason }], usage: { prompt_tokens: 100, completion_tokens: 10, prompt_tokens_details: { cached_tokens: 40 } } }));
  const run = async (answers: Response[], base = 'https://generativelanguage.googleapis.com/v1beta/openai', fallbacks: string[] = []) => {
    const sent: any[] = [], waits: number[] = [], calls: CallRecord[] = []; const real = globalThis.fetch; globalThis.fetch = (async (u: string, i: RequestInit) => { sent.push({ url: u, auth: new Headers(i.headers).get('authorization'), ...JSON.parse(String(i.body)) }); return answers.shift()!; }) as typeof fetch;
    try { const p = new OpenAiCompatibleProvider({ apiKey: 'k', baseUrl: base, models: { strong: 'm', fast: 'm' }, fallbacks, wait: async ms => { waits.push(ms); } }); const out = await ask(new Session(p, 9, c => { calls.push(c); })).catch(e => e as Error); return { out, sent, waits, calls }; } finally { globalThis.fetch = real; }
  };
  it('asks for JSON and reads it', async () => { const r = await run([reply('```json\n{"n":3}\n```')]); expect(r.out).toEqual({ n: 3 }); expect(r.sent[0]).toMatchObject({ url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', auth: 'Bearer k', max_tokens: 32000, response_format: { type: 'json_object' } }); expect(r.sent[0].messages[0].content).toContain('"n"'); expect(r.calls[0]).toMatchObject({ input: 60, cacheRead: 40, costUsd: null }); });
  it('uses the newer length setting for OpenAI itself', async () => { const r = await run([reply('{"n":3}')], 'https://api.openai.com/v1/'); expect(r.sent[0].max_completion_tokens).toBe(32000); expect(r.sent[0].max_tokens).toBeUndefined(); });
  it('corrects bad JSON and cut-off answers', async () => { const r = await run([reply('sorry'), reply('{"n":', 'length'), reply('{"n":4}')]); expect(r.out).toEqual({ n: 4 }); });
  it('waits when asked to slow down', async () => { const r = await run([new Response('slow down', { status: 429, headers: { 'retry-after': '7' } }), reply('{"n":4}')]); expect(r.out).toEqual({ n: 4 }); expect(r.waits).toEqual([7000]); });
  it('explains a used-up quota without retrying', async () => { const r = await run([new Response('insufficient_quota', { status: 429 })]); expect(String(r.out)).toMatch(/used up/); expect(r.sent).toHaveLength(1); });
  const busy = () => new Response('high demand', { status: 503 });
  it('moves to another model when one is busy, and records which answered', async () => { const r = await run([busy(), reply('{"n":4}')], undefined, ['b']); expect(r.out).toEqual({ n: 4 }); expect(r.sent.map(x => x.model)).toEqual(['m', 'b']); expect(r.waits).toEqual([]); expect(r.calls[0]!.model).toBe('b'); });
  it('waits longer each time, then explains plainly', async () => { const r = await run(Array.from({ length: 5 }, busy)); expect(r.waits).toEqual([10_000, 25_000, 45_000, 60_000]); expect(String(r.out)).toMatch(/overloaded right now. Nothing is lost/); });
  it('skips a model whose daily limit is used up, or that does not exist', async () => { const r = await run([new Response('quota per day', { status: 429 }), new Response('', { status: 404 }), reply('{"n":4}')], undefined, ['b', 'c']); expect(r.out).toEqual({ n: 4 }); expect(r.sent.map(x => x.model)).toEqual(['m', 'b', 'c']); });
  it('explains a refused key', async () => { expect(String((await run([new Response('no', { status: 401 })])).out)).toMatch(/key was refused/); });
  it('limits calls when the price is unknown', async () => { const s = new Session({ name: 'q', call: async () => ({ input: { n: 1 }, text: '', stop: 'stop', usage: { ...use, model: 'free' } }) }, 1, () => {}); for (let i = 0; i < MAX_UNPRICED_CALLS; i++) await ask(s); await expect(ask(s)).rejects.toThrow(/Stopped after/); });
  it('reads JSON only', () => { expect(readJson('none')).toBeUndefined(); expect(readJson('x {"a":{"b":1}} y')).toEqual({ a: { b: 1 } }); });
});
