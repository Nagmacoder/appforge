import { Hammer, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Blueprint } from './Blueprint';
import { api, errorText, type Info, type ProjectRow } from './api';

const EXAMPLES = ['We need an app for employees to request leave and managers to approve it.', 'Track laptops and phones: who has each one, when it is due back, and what needs repair.', 'A simple project tracker with clients, projects and tasks for a small agency.'];

export function Home() {
  const [prompt, setPrompt] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [info, setInfo] = useState<Info>(); const [list, setList] = useState<ProjectRow[]>(); const [sure, setSure] = useState('');
  const load = () => api<ProjectRow[]>('projects').then(setList, e => setError(errorText(e)));
  useEffect(() => { api<Info>('info').then(setInfo, () => {}); void load(); }, []);
  const go = async (e: FormEvent) => { e.preventDefault(); if (!prompt.trim()) return; setBusy(true); setError(''); try { location.hash = `/${(await api<{ id: string }>('projects', 'POST', { prompt })).id}`; } catch (x) { setError(errorText(x)); setBusy(false); } };
  const remove = async (id: string) => { try { await api(`projects/${id}`, 'DELETE'); setSure(''); await load(); } catch (e) { setError(errorText(e)); } };
  return (
    <main className="min-h-screen lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,42%)]">
      <div className="mx-auto w-full max-w-2xl px-5 py-10 sm:px-10 lg:py-14">
        <p className="flex items-center gap-2 font-display text-lg font-semibold text-forge"><Hammer size={20} aria-hidden />AppForge</p>
        <h1 className="mt-12 text-5xl font-semibold leading-[1.02] tracking-[-0.03em] sm:text-6xl">What does your team need?</h1>
        <p className="mt-5 max-w-lg text-lg text-mute">Describe it in your own words. You will see and correct the plan before anything is built.</p>
        {info?.provider === 'scripted' && <p className="mt-6 rounded-md bg-spark/25 px-4 py-3 text-sm">Test mode. Answers are hand-written examples about leave requests, not from a model.</p>}
        {info && !info.ready && <p className="mt-6 rounded-md bg-spark/25 px-4 py-3 text-sm">No model API key yet. Add your key to the .env file, then restart.</p>}
        <form onSubmit={go} className="mt-8 rounded-lg border-2 border-ink bg-panel focus-within:border-forge">
          <label className="sr-only" htmlFor="prompt">Describe your app</label>
          <textarea id="prompt" autoFocus rows={4} maxLength={8000} value={prompt} disabled={busy} onChange={e => setPrompt(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit(); }} className="block w-full resize-y rounded-lg bg-transparent p-4 text-base outline-none placeholder:text-mute" placeholder="Who will use it, what do they keep track of, and what happens step by step?" />
          <div className="flex items-center justify-between gap-3 border-t border-line p-2.5 pl-4"><span className="text-sm text-mute">{busy ? 'Opening your project' : 'Ctrl + Enter to send'}</span><button className="btn btn-main min-h-10 px-5" disabled={busy || !prompt.trim()}>{busy ? <><span className="ring" aria-hidden />Planning…</> : 'Plan my app'}</button></div>
        </form>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        <p className="mt-6 text-sm font-medium">Or start from an example</p>
        <ul className="mt-2 divide-y divide-line border-y border-line">{EXAMPLES.map(x => <li key={x}><button onClick={() => { setPrompt(x); document.getElementById('prompt')?.focus(); }} className="block w-full py-2.5 text-left text-sm text-mute hover:text-forge">{x}</button></li>)}</ul>
        {!!list?.length && <section className="mt-12"><h2 className="text-xl font-semibold">Your apps</h2><ul className="mt-3 divide-y divide-line border-y border-line">{list.map(p => <li key={p.id} className="flex items-center gap-3 py-3">
          <a href={`#/${p.id}`} className="min-w-0 flex-1 truncate font-medium hover:text-forge">{p.name}</a><span className="text-sm text-mute">{p.version ? `Version ${p.version}` : 'Planning'}</span>
          {sure === p.id ? <span className="flex gap-2"><button className="btn text-red-700" onClick={() => remove(p.id)}>Delete for good</button><button className="btn" onClick={() => setSure('')}>Keep</button></span> : <button className="p-2 text-mute hover:text-red-700" aria-label={`Delete ${p.name}`} onClick={() => setSure(p.id)}><Trash2 size={16} /></button>}</li>)}</ul></section>}
      </div>
      <div className="sheet sticky top-0 hidden h-screen place-items-center p-10 lg:grid"><Blueprint busy={busy} className="w-full max-w-xl" /></div>
    </main>
  );
}
