import { ArrowUp, ChevronLeft, CircleCheck, CircleDashed, CircleX, Square } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api, errorText, type Check, type Info, type State } from './api';
import { CodeTab } from './CodeTab';
import { EnterpriseTab } from './EnterpriseTab';
import { Planning, useElapsed } from './Planning';
import { SpecTab } from './SpecTab';

export type Act = (path: string, body?: unknown, method?: string) => Promise<boolean>;
type Tab = 'preview' | 'spec' | 'code' | 'versions' | 'enterprise';
const words: Record<Check['status'], string> = { passed: 'Passed', failed: 'Failed', not_run: 'Not run' };
export function StatusIcon({ s }: { s: Check['status'] }) { const I = { passed: CircleCheck, failed: CircleX, not_run: CircleDashed }[s]; return <I size={17} role="img" aria-label={words[s]} className={`mt-0.5 shrink-0 ${{ passed: 'text-emerald-700', failed: 'text-red-700', not_run: 'text-mute' }[s]}`} />; }

export function Workspace({ id }: { id: string }) {
  const [s, setS] = useState<State>(); const [info, setInfo] = useState<Info>(); const [error, setError] = useState(''); const [tab, setTab] = useState<Tab>('spec'); const [missing, setMissing] = useState(''); const seen = useRef('');
  const load = useCallback(() => api<State>(`projects/${id}`).then(setS, e => setMissing(errorText(e))), [id]);
  useEffect(() => { api<Info>('info').then(setInfo, () => {}); void load(); const ev = new EventSource(`/api/projects/${id}/events`); let t = 0; ev.onmessage = () => { clearTimeout(t); t = window.setTimeout(load, 60); }; return () => { ev.close(); clearTimeout(t); }; }, [id, load]);
  // Move to the tab that matters when something new is ready.
  const mark = s ? `${s.versions[0]?.number ?? 0}/${s.spec?.status === 'proposed' ? s.spec.id : ''}/${s.enterprise ? JSON.stringify([s.enterprise.fromVersion, s.enterprise.ok]) : ''}` : '';
  useEffect(() => { if (!s || seen.current === mark) return; const [v, p, e] = mark.split('/'), [ov, , oe] = seen.current.split('/'); if (p) setTab('spec'); else if (seen.current && e !== oe && e) setTab('enterprise'); else if (v !== '0' && v !== ov) setTab('preview'); seen.current = mark; }, [mark, s]);
  const act: Act = async (path, body, method = 'POST') => { setError(''); try { await api(`projects/${id}/${path}`, method, body); await load(); return true; } catch (e) { setError([errorText(e), ...((e as { details?: string[] }).details ?? [])].join('\n')); return false; } };
  if (missing && !s) return <main className="p-10"><p role="alert">{missing}</p><a className="btn mt-4" href="#">Back to your apps</a></main>;
  if (!s) return <p className="flex items-center gap-3 p-10 text-mute" role="status"><span className="ring text-forge" aria-hidden />Opening your project</p>;
  const running = s.job?.status === 'running'; const built = s.versions.length > 0;
  const tabs: [Tab, string, boolean][] = [['preview', 'Preview', built], ['spec', 'Spec', !!s.spec], ['code', 'Code', built], ['versions', 'Versions', built], ['enterprise', 'Enterprise', built]];
  const planning = running && !built && (!s.spec || s.job!.kind === 'build');
  const shown = tabs.find(t => t[0] === tab)?.[2] ? tab : 'spec';
  return (
    <div className="flex min-h-screen flex-col lg:h-screen">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-panel px-4 py-2.5">
        <a href="#" className="flex items-center gap-1 text-sm text-mute hover:text-ink"><ChevronLeft size={16} aria-hidden />Apps</a><h1 className="min-w-0 flex-1 truncate font-semibold">{s.project.name}</h1>
        {info?.provider === 'scripted' && <span className="rounded bg-spark/30 px-2 py-0.5 text-xs">Test mode</span>}
        <span className="text-sm tabular-nums text-mute" title={`${s.cost.calls} model calls`}>{s.cost.unpriced && info?.provider !== 'scripted' ? 'Cost unknown for this model' : `$${s.cost.usd.toFixed(2)} spent`}</span>
      </header>
      <div className={`h-[3px] ${running ? 'bar' : ''}`} aria-hidden />
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <section aria-label="Conversation" className="flex min-h-0 flex-col border-line bg-panel lg:w-[25rem] lg:shrink-0 lg:border-r">
          <Conversation s={s} running={running} act={act} />
          {error && <p role="alert" className="mx-4 mb-2 max-h-40 overflow-y-auto whitespace-pre-line rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          <Composer disabled={running || !s.spec} hint={!s.spec ? 'Answer the questions first' : built ? 'Ask for a change' : 'Tell me what to correct'} send={t => act('messages', { text: t })} />
        </section>
        <section aria-label="Project" className="flex min-h-[70vh] min-w-0 flex-1 flex-col">
          <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-line px-3 pt-2">{tabs.map(([t, name, on]) => <button key={t} role="tab" aria-selected={shown === t} disabled={!on} onClick={() => setTab(t)} className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm disabled:opacity-40 ${shown === t ? 'border-forge font-medium text-forge' : 'border-transparent text-mute hover:text-ink'}`}>{name}{t === 'spec' && s.spec?.status === 'proposed' && <span className="ml-1.5 inline-block size-2 rounded-full bg-spark" aria-label="waiting for you" />}</button>)}</div>
          <div className="min-h-0 flex-1 overflow-auto">
            {shown === 'preview' && <Preview s={s} port={info?.previewPort} />}
            {planning && <Planning job={s.job!} />}
            {!planning && shown === 'spec' && (s.spec ? <SpecTab key={s.spec.id} s={s} running={running} act={act} /> : <Waiting s={s} />)}
            {shown === 'code' && <CodeTab id={id} s={s} />}
            {shown === 'versions' && <Versions s={s} running={running} act={act} />}
            {shown === 'enterprise' && <EnterpriseTab id={id} s={s} running={running} act={act} />}
          </div>
        </section>
      </div>
    </div>
  );
}
const Waiting = ({ s }: { s: State }) => <div className="mx-auto max-w-md p-12 text-center text-mute"><p className="font-medium text-ink">{s.project.assessment ? 'The spec appears here' : 'Your plan is not ready yet'}</p><p className="mt-1 text-sm">{s.project.assessment ? 'Your answers shape it. You can correct anything before the build.' : 'The last step did not finish. Use Try again in the conversation.'}</p></div>;

function Conversation({ s, running, act }: { s: State; running: boolean; act: Act }) {
  const end = useRef<HTMLDivElement>(null); useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [s.messages.length, s.job?.events.length]);
  const [editing, setEditing] = useState(false); const j = s.job; const canRetry = !running && !!j && ['failed', 'stopped'].includes(j.status) && j.kind !== 'restore';
  const ask = !s.spec && !running && s.project.assessment;
  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
      {s.messages.map(m => <div key={m.id} className={m.role === 'user' ? 'ml-8 whitespace-pre-line rounded-xl rounded-br-sm bg-forge-soft px-3.5 py-2.5 text-sm' : m.role === 'error' ? 'whitespace-pre-line break-words rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-900' : 'mr-4 whitespace-pre-line text-sm'}>{m.content}</div>)}
      {running && <Progress s={s} act={act} />}
      {canRetry && <button className="btn btn-main" onClick={() => act('retry')}>Try again</button>}
      {ask && (!canRetry || editing) && <Questions s={s} act={act} />}
      {ask && canRetry && !editing && !!s.project.assessment && <button className="btn ml-2" onClick={() => setEditing(true)}>Change my answers</button>}
      <div ref={end} />
    </div>
  );
}
function Progress({ s, act }: { s: State; act: Act }) {
  const e = s.job!.events; const time = useElapsed(s.job!.started_at);
  return <div className="rounded-xl border border-line p-3.5 text-sm"><ul className="space-y-1">{e.slice(-6).map((x, i, a) => <li key={`${e.length}-${i}`} className={`flex items-start gap-2 ${i === a.length - 1 ? 'font-medium' : 'text-mute'}`}>{i === a.length - 1 ? <span className="ring mt-1 text-forge" aria-hidden /> : <CircleCheck size={14} className="mt-1 shrink-0" aria-hidden />}{x}</li>)}{!e.length && <li className="flex items-center gap-2"><span className="ring text-forge" aria-hidden />Starting</li>}</ul><p className="mt-2 text-xs tabular-nums text-mute">{time}</p><button className="btn mt-3" onClick={() => act('stop')}><Square size={12} aria-hidden />Stop</button></div>;
}
function Questions({ s, act }: { s: State; act: Act }) {
  const a = s.project.assessment!; const [v, setV] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false); const set = (k: string, t: string) => setV(x => ({ ...x, [k]: t }));
  const go = async (e: FormEvent) => { e.preventDefault(); setBusy(true); if (!await act('answers', { answers: v })) setBusy(false); };
  return (
    <form onSubmit={go} className="space-y-5">{a.support !== 'none' && a.questions.map(q => <fieldset key={q.id} className="rounded-xl border border-line p-3.5"><legend className="float-left w-full text-sm font-medium">{q.question}</legend><p className="clear-both text-xs text-mute">{q.why}</p>
      <div className="mt-2.5 flex flex-wrap gap-1.5">{[...q.options, ''].map(o => { const on = (v[q.id] ?? '') === o; return <button type="button" key={o || 'any'} aria-pressed={on} onClick={() => set(q.id, o)} className={`rounded-lg border px-2.5 py-1 text-left text-sm ${on ? 'border-forge bg-forge-soft text-forge' : 'border-line hover:border-mute'}`}>{o || 'You decide'}</button>; })}</div>
      <input aria-label={`Your own answer: ${q.question}`} className="field mt-2" placeholder="Or write your own answer" value={q.options.includes(v[q.id] ?? '') ? '' : v[q.id] ?? ''} onChange={e => set(q.id, e.target.value)} /></fieldset>)}
      <button className="btn btn-main w-full" disabled={busy}>{a.support === 'none' ? 'Plan the nearest version' : 'Write the spec'}</button></form>
  );
}
function Composer({ disabled, hint, send }: { disabled: boolean; hint: string; send: (t: string) => Promise<boolean> }) {
  const [t, setT] = useState(''); const go = async (e?: FormEvent) => { e?.preventDefault(); const x = t.trim(); if (!x || disabled) return; setT(''); if (!await send(x)) setT(x); };
  return <form onSubmit={go} className="border-t border-line p-3"><div className="flex items-end gap-2 rounded-xl border border-line p-1.5 focus-within:border-forge"><label className="sr-only" htmlFor="msg">{hint}</label><textarea id="msg" rows={2} maxLength={4000} value={t} disabled={disabled} onChange={e => setT(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void go(); } }} placeholder={hint} className="min-w-0 flex-1 resize-none bg-transparent p-1.5 text-sm outline-none placeholder:text-mute" /><button className="btn btn-main !px-2" aria-label="Send" disabled={disabled || !t.trim()}><ArrowUp size={16} /></button></div></form>;
}
function Preview({ s, port }: { s: State; port?: number }) {
  const v = s.versions[0]!; if (!port) return null; const src = `http://${location.hostname}:${port}/${s.project.id}/${v.number}/index.html`;
  return <div className="flex h-full min-h-[70vh] flex-col"><p className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-panel px-4 py-1.5 text-xs text-mute"><span>Version {v.number}. Example data, reset on reload.</span><a className="font-medium text-forge hover:underline" href={src} target="_blank" rel="noreferrer">Open in a new tab</a></p><iframe key={src} title="Preview of your app" src={src} sandbox="allow-scripts allow-forms allow-modals" className="w-full flex-1 bg-white" /></div>;
}
export const Panel = ({ title, children, side }: { title: string; children: ReactNode; side?: ReactNode }) => <section className="border-t border-line py-6 first:border-0"><div className="mb-3 flex items-center justify-between gap-3"><h2 className="font-semibold">{title}</h2>{side}</div>{children}</section>;
export function CheckList({ checks }: { checks: Check[] }) { return <ul className="space-y-2 text-sm">{checks.map(c => <li key={c.name} className="flex gap-2"><StatusIcon s={c.status} /><div className="min-w-0"><p>{c.name}</p>{c.status !== 'passed' ? <p className="line-clamp-4 break-words text-xs text-mute">{c.detail}</p> : c.notes.map(n => <p key={n} className="text-xs text-mute">{n}</p>)}</div></li>)}</ul>; }
function Versions({ s, running, act }: { s: State; running: boolean; act: Act }) {
  return <div className="mx-auto max-w-3xl px-5">{s.job?.status === 'failed' && s.job.checks?.some(c => c.status === 'failed') && <Panel title="Last attempt failed"><CheckList checks={s.job.checks} /></Panel>}
    {s.versions.map((v, i) => <Panel key={v.number} title={`Version ${v.number}${i ? '' : ' (current)'}`} side={i > 0 && <button className="btn" disabled={running} onClick={() => act('restore', { version: v.number })}>Restore</button>}><p className="mb-3 whitespace-pre-line text-sm text-mute">{v.note}, {new Date(v.createdAt).toLocaleString()}</p><CheckList checks={v.checks} />{v.repairs > 0 && <p className="mt-2 text-xs text-mute">Automatic fixes needed: {v.repairs}</p>}</Panel>)}</div>;
}
