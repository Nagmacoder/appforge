import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, errorText, type State } from './api';

export function CodeTab({ id, s }: { id: string; s: State }) {
  const [which, setWhich] = useState<'prototype' | 'enterprise'>('prototype'); const [files, setFiles] = useState<string[]>([]); const [open, setOpen] = useState(''); const [text, setText] = useState(''); const v = s.versions[0]?.number; const ent = s.enterprise ? JSON.stringify(s.enterprise.readiness.evidence.length) + s.enterprise.fromVersion : '';
  useEffect(() => { let on = true; api<string[]>(`projects/${id}/files/${which}`).then(f => { if (!on) return; setFiles(f); setOpen(o => (f.includes(o) ? o : f.find(x => /pages\//.test(x)) ?? f[0] ?? '')); }, e => on && setText(errorText(e))); return () => { on = false; }; }, [id, which, v, ent]);
  useEffect(() => { if (!open) return; let on = true; fetch(`/api/projects/${id}/file/${which}?path=${encodeURIComponent(open)}`).then(r => (r.ok ? r.text() : '')).then(t => on && setText(t)); return () => { on = false; }; }, [id, which, open, v, ent]);
  return <div className="flex h-full flex-col"><div className="flex flex-wrap items-center gap-2 border-b border-line bg-panel px-4 py-2"><select aria-label="Which code" className="field !w-auto" value={which} onChange={e => { setOpen(''); setWhich(e.target.value as typeof which); }}><option value="prototype">Prototype</option>{s.enterprise && <option value="enterprise">Enterprise app</option>}</select><a className="btn ml-auto" href={`/api/projects/${id}/download/${which}`}><Download size={15} aria-hidden />Download with git history</a></div>
    <div className="flex min-h-0 flex-1 flex-col md:flex-row"><ul className="max-h-60 overflow-auto border-line py-2 text-xs md:max-h-none md:w-72 md:border-r">{files.map(f => <li key={f}><button onClick={() => setOpen(f)} aria-current={f === open} className={`block w-full break-all px-4 py-1 text-left ${f === open ? 'bg-forge-soft text-forge' : 'hover:bg-panel'}`}>{f}</button></li>)}</ul><pre tabIndex={0} className="min-w-0 flex-1 overflow-auto bg-panel p-4 text-xs leading-5"><code>{text}</code></pre></div></div>;
}
