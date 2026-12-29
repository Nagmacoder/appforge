// Runs the five evaluation prompts with a real model and writes what happened to docs/EVALUATION.md.
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT } from '@appforge/generator-prototype';
import { DEMO, drive, openTool } from './drive';

const CASES = [
  { name: 'Demo', prompt: DEMO.prompt, followUps: [DEMO.followUp], upgrade: true },
  { name: 'Vague', prompt: 'Build something to manage my clinic.' },
  { name: 'Detailed', prompt: 'An inventory tracker. Clerks record stock coming in and going out. Owners manage items and see everything. Each item has a name, a unique SKU, a quantity in stock, a price and a reorder level. Stock can never go below zero. The first screen shows items at or below their reorder level. Clerks see all items but only their own movements.' },
  { name: 'Relational', prompt: 'A project tracker for an agency: clients have projects, projects have tasks, and people log time entries against tasks. Leads manage everything, members update tasks and log their own time.' },
  { name: 'Beyond the limits', prompt: 'Build a real-time multiplayer game with payments.' },
];
const t = await openTool(); if (t.c.provider === 'scripted') { console.error('Evaluation needs a real model. Set APPFORGE_PROVIDER to anthropic or openai.'); await t.close(); process.exit(1); }
const rows: string[] = [], details: string[] = [];
for (const c of CASES) {
  const t0 = Date.now(); let id = '', error = ''; console.log(`\n${c.name}: ${c.prompt}`); try { await drive(t, { ...c, onProject: x => { id = x; } }); } catch (e) { error = e instanceof Error ? e.message : String(e); }
  const s = id ? await t.service.state(id) : null; const first = s?.versions.at(-1); const q = s?.project.assessment?.questions ?? [];
  const cell = (x: string) => x.replaceAll('|', '\\|').replaceAll('\n', ' ');
  rows.push(`| ${c.name} | ${first ? (first.repairs || first.fallbacks.length ? 'After fixes' : 'Yes') : 'No'} | ${first?.repairs ?? '–'} | ${first?.fallbacks.length ?? '–'} | ${s?.versions.length ?? 0} | ${q.length} | ${((Date.now() - t0) / 60_000).toFixed(1)} min | ${s?.cost.unpriced ? 'Price not set' : `$${(s?.cost.usd ?? 0).toFixed(2)}`} | ${s?.enterprise ? `${s.enterprise.readiness.requirements.filter(r => r.status === 'passed').length} of ${s.enterprise.readiness.requirements.length} passed` : '–'} | ${cell(error.slice(0, 200)) || 'None'} |`);
  const m = s?.spec?.spec; details.push(`### ${c.name}\n\n> ${c.prompt}\n\nUnderstanding: ${s?.project.assessment?.understanding ?? '–'}\n\nSupport: ${s?.project.assessment?.support ?? '–'}. ${s?.project.assessment?.supportNote ?? ''}\n\nQuestions:\n${q.map(x => `- ${x.question}`).join('\n') || '- None'}\n\n${m ? `Spec: ${m.roles.length} roles, ${m.entities.length} record types (${m.entities.map(e => e.name).join(', ')}), ${m.screens.length} screens, ${m.workflows.length} workflows, ${m.rules.length} rules.\n\nAssumptions:\n${m.assumptions.map(x => `- ${x}`).join('\n')}\n\nLeft out:\n${m.outOfScope.map(x => `- ${x}`).join('\n') || '- Nothing'}` : ''}\n${error ? `\nFailure:\n\n\`\`\`\n${error.slice(0, 3000)}\n\`\`\`\n` : ''}\nSpec quality, judged by a person: [AUTHOR TO COMPLETE]\n`); console.log(rows.at(-1));
}
await writeFile(join(ROOT, 'docs/EVALUATION.md'), `# Evaluation\n\nRun on ${new Date().toISOString()} with ${t.c.strong}. Clarifying questions got their first suggested answer. Written by scripts/evaluate.ts.\n\n| Case | First build worked | Repairs | Fallback pages | Versions | Questions | Time | Cost | Enterprise | Failure |\n|---|---|---|---|---|---|---|---|---|---|\n${rows.join('\n')}\n\n${details.join('\n')}`);
await t.close(); console.log('\nWritten to docs/EVALUATION.md'); process.exit(0);
