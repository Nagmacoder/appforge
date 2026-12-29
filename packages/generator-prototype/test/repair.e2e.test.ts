import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ScriptedProvider, Session } from '@appforge/llm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { leaveSpec, overviewPage, scriptedAnswer } from '../../../fixtures/leave';
import { buildPrototype } from '../src/index';

let dir: string; beforeAll(async () => { dir = await mkdtemp(join(tmpdir(), 'appforge-repair-')); }); afterAll(() => rm(dir, { recursive: true, force: true }));
const typeError = overviewPage.replace('user.name.split', 'user.nickname.split'), crash = overviewPage.replace('const { user } = useSession();', "const { user } = useSession();\n  const list: string[] = [];\n  if (list[0]!.length > 3) return null;");
const go = (first: string, fix: string[], extra = {}) => { let repairs = 0; const errors: string[] = []; const s = new Session(new ScriptedProvider(r => { if (r.task === 'write page' || r.task === 'edit page') return { code: first }; if (r.task === 'repair page') { errors.push(r.turns[0]!.content); return { code: fix[Math.min(repairs++, fix.length - 1)]! }; } return scriptedAnswer(r); }), 5, () => {}); return buildPrototype({ dir: join(dir, 'a'), spec: leaveSpec, session: s, emit: () => {}, ...extra }).then(r => ({ r, repairs, errors })); };

it('repairs a page that does not compile, using the real error', async () => { const { r, errors } = await go(typeError, [overviewPage]); expect(r).toMatchObject({ ok: true, repairs: 1, fallbacks: [] }); expect(errors[0]).toContain('nickname'); });
it('repairs a page that crashes when opened', async () => { const { r, errors } = await go(crash, [overviewPage]); expect(r).toMatchObject({ ok: true, repairs: 1 }); expect(errors[0]).toMatch(/Uncaught|Console error|crashed/); });
it('uses the standard page after three failed repairs, and says so', async () => { const { r, repairs } = await go(typeError, [typeError]); expect(repairs).toBe(3); expect(r).toMatchObject({ ok: true, fallbacks: ['overview'] }); expect(r.state.pages.overview!.origin).toBe('fallback'); });
it('does not replace a working page when a change keeps failing', async () => { const good = (await go(overviewPage, [overviewPage])).r; const { r } = await go(typeError, [typeError], { previous: good.state, edits: [{ screen: 'overview', instruction: 'x' }] }); expect(r.ok).toBe(false); expect(r.error).toContain('nickname'); expect(good.state.pages.overview!.code).toBe(overviewPage); });
