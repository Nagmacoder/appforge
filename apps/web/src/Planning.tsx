import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { State } from './api';
import { Blueprint } from './Blueprint';

type Job = NonNullable<State['job']>;
export function useElapsed(since: string) {
  const [now, setNow] = useState(Date.now()); useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.round((now - Date.parse(since)) / 1000)); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}
const TITLES: Record<string, string> = { understand: 'Planning your app', spec: 'Writing the plan', build: 'Building your app', change: 'Working on your change', enterprise: 'Preparing the production app', restore: 'Restoring' };
const STAGES: Record<string, [string, RegExp][]> = {
  understand: [['Read your request', /reading/i], ['Decide what to ask', /writing the spec/i]],
  spec: [['Take in your answers', /./], ['Write screens, data and rules', /writing the spec/i], ['Check it for gaps', /$^/]],
  build: [['Plan the screens', /planning/i], ['Write the pages', /writing/i], ['Put it together', /putting/i], ['Test it in a browser', /every screen|adding records/i]],
};
/** Fills the project area while there is nothing to show yet. */
export function Planning({ job }: { job: Job }) {
  const time = useElapsed(job.started_at); const stages = STAGES[job.kind] ?? []; const now = job.events.at(-1) ?? 'Starting';
  const reached = Math.max(0, stages.reduce((n, [, re], i) => (job.events.some(e => re.test(e)) ? i : n), 0));
  return (
    <div className="sheet flex min-h-full flex-col items-center justify-center gap-8 px-6 py-10 text-white lg:flex-row lg:gap-14" role="status">
      <Blueprint busy className="w-full max-w-md" />
      <div className="w-full max-w-xs">
        <h2 className="text-3xl font-semibold leading-tight tracking-tight">{TITLES[job.kind] ?? 'Working'}</h2>
        {!!stages.length && <ol className="mt-6 space-y-3">{stages.map(([label], i) => <li key={label} className={`flex items-center gap-3 ${i > reached ? 'text-white/60' : ''}`}><span className="grid size-5 place-items-center">{i < reached ? <Check size={18} aria-hidden /> : i === reached ? <span className="ring text-spark" /> : <span className="size-2 rounded-full border border-white/60" />}</span>{label}</li>)}</ol>}
        <p className="mt-6 border-t border-white/25 pt-4 text-sm" aria-live="polite">{now}</p>
        <p className="mt-1 text-sm tabular-nums text-white/75" aria-hidden>{time}</p>
        <p className="mt-4 text-sm text-white/75">Free AI models can take several minutes. Your work is saved, so you can leave this page and come back.</p>
      </div>
    </div>
  );
}
