// One small real model call, to check the key, the model name and the price. Costs well under a cent.
import { assess } from '@appforge/generator-prototype';
import { Session } from '@appforge/llm';
import { makeProvider, readConfig } from '../apps/api/src/config';

const c = readConfig(); if (c.provider === 'scripted') throw new Error('Set APPFORGE_PROVIDER to anthropic or openai');
const s = new Session(await makeProvider(c), 0.5, x => console.log(`${x.model}: ${x.input} in, ${x.output} out, ${x.costUsd === null ? 'price unknown' : `$${x.costUsd.toFixed(4)}`}, ${(x.ms / 1000).toFixed(1)} s, ${x.ok ? 'ok' : `problem: ${x.error}`}`));
const a = await assess(s, 'A list of books our reading group owns, and who has borrowed each one.');
console.log(`\n${a.understanding}\n${a.questions.map(q => `- ${q.question}`).join('\n')}`);
