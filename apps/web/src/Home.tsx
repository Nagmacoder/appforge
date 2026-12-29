import { ArrowRight, Hammer, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, errorText, type Info, type ProjectRow } from './api';

const EXAMPLES = ['We need an app for employees to request leave and managers to approve it.', 'Track laptops and phones: who has each one, when it is due back, and what needs repair.', 'A simple project tracker with clients, projects and tasks for a small agency.'];

export function Home() {
  const [prompt, setPrompt] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [info, setInfo] = useState<Info>(); const [list, setList] = useState<ProjectRow[]>(); const [sure, setSure] = useState('');
  const load = () => api<ProjectRow[]>('projects').then(setList, e => setError(errorText(e)));
  useEffect(() => { api<Info>('info').then(setInfo, () => {}); void load(); }, []);
  const go = async (e: FormEvent) => { e.preventDefault(); if (!prompt.trim()) return; setBusy(true); setError(''); try { location.hash = `/${(await api<{ id: string }>('projects', 'POST', { prompt })).id}`; } catch (x) { setError(errorText(x)); setBusy(false); } };
  const remove = async (id: string) => { try { await api(`projects/${id}`, 'DELETE'); setSure(''); await load(); } catch (e) { setError(errorText(e)); } };
  return (
    <main className="mx-auto max-w-3xl px-5 py-12 sm:py-20">
      <p className="flex items-center gap-2 font-semibold text-forge"><Hammer size={18} aria-hidden />AppForge</p>
      <h1 className="mt-6 text-3xl font-semibold tracking-tight sm:text-4xl">What does your team need?</h1>
      <p className="mt-3 max-w-xl text-mute">Describe it in your own words. You will see and correct the plan before anything is built.</p>
      {info?.provider === 'scripted' && <p className="mt-6 rounded-lg bg-spark/25 px-4 py-3 text-sm">Test mode. Answers are hand-written examples about leave requests, not from a model.</p>}
      {info && !info.ready && <p className="mt-6 rounded-lg bg-spark/25 px-4 py-3 text-sm">No model API key yet. Add ANTHROPIC_API_KEY to the .env file, then restart.</p>}
      <form onSubmit={go} className="mt-8 rounded-2xl border border-line bg-panel p-3 shadow-sm focus-within:border-forge">
        <label className="sr-only" htmlFor="prompt">Describe your app</label>
        <textarea id="prompt" autoFocus rows={4} maxLength={8000} value={prompt} onChange={e => setPrompt(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit(); }} className="w-full resize-y rounded-lg p-2 outline-none placeholder:text-mute" placeholder="Who will use it, what do they keep track of, and what happens step by step?" />
        <div className="flex justify-end"><button className="btn btn-main" disabled={busy || !prompt.trim()}>{busy ? 'Starting…' : 'Plan my app'}<ArrowRight size={16} aria-hidden /></button></div>
      </form>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <div className="mt-4 space-y-1">{EXAMPLES.map(x => <button key={x} onClick={() => setPrompt(x)} className="block rounded-md px-2 py-1 text-left text-sm text-mute hover:bg-panel hover:text-ink">{x}</button>)}</div>
      {!!list?.length && <section className="mt-14"><h2 className="text-sm font-semibold">Your apps</h2><ul className="mt-3 divide-y divide-line border-y border-line">{list.map(p => <li key={p.id} className="flex items-center gap-3 py-3">
        <a href={`#/${p.id}`} className="min-w-0 flex-1 truncate font-medium hover:text-forge">{p.name}</a><span className="text-sm text-mute">{p.version ? `Version ${p.version}` : 'Planning'}</span>
        {sure === p.id ? <span className="flex gap-2"><button className="btn text-red-700" onClick={() => remove(p.id)}>Delete for good</button><button className="btn" onClick={() => setSure('')}>Keep</button></span> : <button className="p-2 text-mute hover:text-red-700" aria-label={`Delete ${p.name}`} onClick={() => setSure(p.id)}><Trash2 size={16} /></button>}</li>)}</ul></section>}
    </main>
  );
}
