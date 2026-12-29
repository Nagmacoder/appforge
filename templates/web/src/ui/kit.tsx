import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ButtonHTMLAttributes, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, Inbox, Plus, Search } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { meta } from '../generated/meta';
import type { EntityId, EntityMap } from '../generated/types';
import { client, useLoad, useList, useRecord, useUsers } from '../lib/data';
import { AppError, allowed, entityOf, inputFields, isEditable, scopeFor, transitionsFor, validate, workflowOf, type FieldMeta, type Rec } from '../lib/runtime';
import { useSession } from '../lib/session';

/* ---------- basics ---------- */

export function Page({ title, text, actions, children }: { title: string; text?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl"><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>{text && <p className="mt-1 text-sm text-slate-600">{text}</p>}</div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

export function Card({ title, children, className = '' }: { title?: string; children: ReactNode; className?: string }) {
  return <section className={`rounded-lg border border-slate-200 bg-white p-5 ${className}`}>{title && <h2 className="mb-4 text-sm font-semibold">{title}</h2>}{children}</section>;
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' };
export function Button({ variant = 'secondary', className = '', ...p }: ButtonProps) {
  const look = { primary: 'bg-accent text-white hover:opacity-90', secondary: 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50', danger: 'border border-red-200 bg-white text-red-700 hover:bg-red-50' }[variant];
  return <button type="button" {...p} className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${look} ${className}`} />;
}

const tones = { neutral: 'bg-slate-100 text-slate-700', good: 'bg-emerald-50 text-emerald-800', bad: 'bg-red-50 text-red-800', warn: 'bg-amber-50 text-amber-800', accent: 'bg-accent-soft text-accent' };
export function Badge({ tone = 'neutral', children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return <span className={`inline-block whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

export function StatCard({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return <div className="rounded-lg border border-slate-200 bg-white p-5"><p className="text-sm text-slate-600">{label}</p><p className="mt-1 text-3xl font-semibold tabular-nums">{value}</p>{hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}</div>;
}

export function EmptyState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center"><Inbox className="mx-auto text-slate-400" size={28} aria-hidden /><p className="mt-3 font-medium">{title}</p>{text && <p className="mt-1 text-sm text-slate-600">{text}</p>}{action && <div className="mt-4">{action}</div>}</div>;
}
export const Loading = () => <p className="p-6 text-sm text-slate-500" role="status">Loading…</p>;
export const ErrorNote = ({ text }: { text: string }) => <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{text}</p>;

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title} className="m-auto w-full max-w-xl rounded-lg p-6 shadow-xl backdrop:bg-slate-900/40">
      <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">{title}</h2><Button onClick={onClose}>Close</Button></div>
      {children}
    </dialog>
  );
}

/* ---------- toasts ---------- */

const ToastCtx = createContext<(text: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, set] = useState<{ text: string; bad?: boolean; n: number } | null>(null);
  const show = useCallback((text: string, bad?: boolean) => set({ text, bad, n: Date.now() }), []);
  useEffect(() => { if (!t) return; const x = setTimeout(() => set(null), 5000); return () => clearTimeout(x); }, [t]);
  return <ToastCtx.Provider value={show}>{children}{t && <div role={t.bad ? 'alert' : 'status'} className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-md px-4 py-3 text-sm text-white shadow-lg ${t.bad ? 'bg-red-700' : 'bg-slate-900'}`}>{t.text}</div>}</ToastCtx.Provider>;
}
export const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

/* ---------- values ---------- */

/** Names for people and linked records, limited to what this user may read. */
export function useNames(entity: EntityId) {
  const { user } = useSession();
  const refs = [...new Set(entityOf(meta, entity).fields.filter(f => f.type === 'ref').map(f => f.ref as EntityId))].filter(r => scopeFor(meta, user.role, r, 'read') !== 'none');
  const users = useUsers();
  const linked = useLoad(async () => Object.fromEntries(await Promise.all(refs.map(async r => [r, await client.list(r)] as const))) as unknown as Record<string, Rec[]>, `names:${entity}:${user.id}`);
  return useMemo(() => {
    const titleOf = (e: string, r: Rec) => {
      const f = entityOf(meta, e).fields.find(x => x.id === entityOf(meta, e).titleField)!;
      const v = r[f.id];
      return f.type === 'user' ? users.data?.find(u => u.id === v)?.name ?? '' : String(v ?? '') || 'Untitled';
    };
    return {
      ready: !users.loading && !linked.loading,
      person: (id: unknown) => users.data?.find(u => u.id === id)?.name ?? (id ? 'Unknown person' : ''),
      people: users.data ?? [],
      linked: (e: string, id: unknown) => { const r = linked.data?.[e]?.find(x => x.id === id); return r ? titleOf(e, r) : id ? 'Restricted' : ''; },
      options: (e: string) => (linked.data?.[e] ?? []).map(r => ({ id: r.id, label: titleOf(e, r) })),
    };
  }, [users.data, users.loading, linked.data, linked.loading]);
}
type Names = ReturnType<typeof useNames>;

export const formatDate = (v: unknown) => v ? new Date(String(v).slice(0, 10) + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
export function formatValue(f: FieldMeta, v: unknown, names: Names): string {
  if (v === null || v === undefined || v === '') return '–';
  switch (f.type) {
    case 'boolean': return v ? 'Yes' : 'No';
    case 'date': return formatDate(v);
    case 'datetime': return new Date(String(v)).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    case 'number': case 'integer': return Number(v).toLocaleString();
    case 'user': return names.person(v);
    case 'ref': return names.linked(f.ref!, v);
    default: return String(v);
  }
}

export function StatusBadge({ entity, status }: { entity: EntityId; status: unknown }) {
  const w = workflowOf(meta, entity);
  const s = w?.states.find(x => x.id === status);
  const tone = /reject|cancel|declin|fail|overdue|lost|block/i.test(String(status)) ? 'bad' : /approv|done|complet|paid|return|resolv|active|accept|deliver/i.test(String(status)) ? 'good' : status === w?.initial ? 'neutral' : 'warn';
  return <Badge tone={tone}>{s?.label ?? String(status)}</Badge>;
}

/* ---------- workflow buttons ---------- */

export function WorkflowActions({ entity, record }: { entity: EntityId; record: Rec }) {
  const { user } = useSession(); const toast = useToast(); const [busy, setBusy] = useState(false);
  const run = async (id: string, label: string) => {
    setBusy(true);
    try { await client.action(entity, record.id, id); toast(`${label}: done`); } catch (e) { toast(messageOf(e), true); }
    setBusy(false);
  };
  return <>{transitionsFor(meta, user, entity, record).map(t => <Button key={t.id} data-action={t.id} disabled={busy} onClick={e => { e.stopPropagation(); void run(t.id, t.label); }}>{t.label}</Button>)}</>;
}

/* ---------- form ---------- */

const control = 'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm aria-[invalid=true]:border-red-500';

function Input({ f, value, set, names, bad }: { f: FieldMeta; value: unknown; set: (v: unknown) => void; names: Names; bad: boolean }) {
  const p = { id: `f-${f.id}`, name: f.id, className: control, 'aria-invalid': bad, 'aria-describedby': bad ? `e-${f.id}` : undefined };
  const str = value === null || value === undefined ? '' : String(value);
  const pick = (o: { id: string; label: string }[]) => <select {...p} value={str} onChange={e => set(e.target.value || null)}><option value="">Choose…</option>{o.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}</select>;
  switch (f.type) {
    case 'longtext': return <textarea {...p} rows={4} value={str} onChange={e => set(e.target.value)} />;
    case 'boolean': return <input {...p} className="size-4" type="checkbox" checked={value === true} onChange={e => set(e.target.checked)} />;
    case 'enum': return pick((f.options ?? []).map(o => ({ id: o, label: o })));
    case 'user': return pick(names.people.map(u => ({ id: u.id, label: u.name })));
    case 'ref': return pick(names.options(f.ref!));
    case 'number': case 'integer': return <input {...p} type="number" step={f.type === 'integer' ? 1 : 'any'} min={f.min} max={f.max} value={str} onChange={e => set(e.target.value === '' ? null : Number(e.target.value))} />;
    case 'datetime': {
      const local = str && !Number.isNaN(Date.parse(str)) ? new Date(Date.parse(str) - new Date(str).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '';
      return <input {...p} type="datetime-local" value={local} onChange={e => set(e.target.value ? new Date(e.target.value).toISOString() : null)} />;
    }
    default: return <input {...p} type={f.type === 'date' ? 'date' : f.type === 'email' ? 'email' : f.type === 'url' ? 'url' : 'text'} value={str} onChange={e => set(e.target.value)} />;
  }
}

export function EntityForm({ entity, record, onDone, onCancel }: { entity: EntityId; record?: Rec; onDone?: (r: Rec) => void; onCancel?: () => void }) {
  const { user } = useSession(); const toast = useToast(); const names = useNames(entity);
  const e = entityOf(meta, entity); const fields = inputFields(meta, user.role, entity, record ? 'update' : 'create');
  const [data, setData] = useState<Record<string, unknown>>(() => Object.fromEntries(fields.map(f => [f.id, record?.[f.id] ?? (f.type === 'boolean' ? false : null)])));
  const [errors, setErrors] = useState<Record<string, string>>({}); const [failure, setFailure] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (ev: FormEvent) => {
    ev.preventDefault(); setFailure('');
    const all = validate(e, data); const bad = Object.fromEntries(Object.entries(all).filter(([k]) => fields.some(f => f.id === k)));
    setErrors(bad); if (Object.keys(bad).length) return;
    setBusy(true);
    try {
      const out = await (record ? client.update(entity, record.id, data as never) : client.create(entity, data as never));
      toast(record ? 'Changes saved' : `${e.name} added`); onDone?.(out as unknown as Rec);
    } catch (x) { if (x instanceof AppError && x.fields) setErrors(x.fields); setFailure(messageOf(x)); }
    setBusy(false);
  };
  if (!names.ready) return <Loading />;
  return (
    <form onSubmit={submit} noValidate data-form={entity} className="space-y-4">
      {failure && <ErrorNote text={failure} />}
      {fields.map(f => (
        <div key={f.id} className={f.type === 'boolean' ? 'flex flex-row-reverse items-center justify-end gap-2' : 'space-y-1'}>
          <label htmlFor={`f-${f.id}`} className="text-sm font-medium">{f.label}{!f.required && f.type !== 'boolean' && <span className="font-normal text-slate-500"> (optional)</span>}</label>
          <Input f={f} value={data[f.id]} set={v => setData(d => ({ ...d, [f.id]: v }))} names={names} bad={!!errors[f.id]} />
          {errors[f.id] && <p id={`e-${f.id}`} className="text-xs text-red-700">{errors[f.id]}</p>}
        </div>
      ))}
      <div className="flex gap-2 pt-2"><Button type="submit" variant="primary" disabled={busy}>{record ? 'Save changes' : `Add ${e.name.toLowerCase()}`}</Button>{onCancel && <Button onClick={onCancel}>Cancel</Button>}</div>
    </form>
  );
}

/* ---------- screens for one entity ---------- */

const screenFor = (entity: string, type: string, role: string) => meta.screens.find(s => s.entity === entity && s.type === type && s.roles.includes(role));

export function EntityList<E extends EntityId>({ entity, columns, filter }: { entity: E; columns?: string[]; filter?: (r: EntityMap[E]) => boolean }) {
  const { user } = useSession(); const go = useNavigate(); const names = useNames(entity); const { data, loading, error } = useList(entity);
  const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [open, setOpen] = useState<string | null>(null); const [adding, setAdding] = useState(false);
  const e = entityOf(meta, entity); const w = workflowOf(meta, entity);
  const cols = columns ? columns.flatMap(c => e.fields.find(f => f.id === c) ?? []) : [...e.fields].sort((a, b) => Number(b.id === e.titleField) - Number(a.id === e.titleField)).filter(f => f.type !== 'longtext').slice(0, 5);
  const canAdd = scopeFor(meta, user.role, entity, 'create') !== 'none';
  const detail = screenFor(entity, 'detail', user.role), form = screenFor(entity, 'form', user.role);
  if (error) return <ErrorNote text={error} />;
  if (loading || !names.ready) return <Loading />;
  const rows = (data ?? []).filter(r => !filter || filter(r)) as unknown as Rec[];
  const shown = rows.filter(r => (!status || r.status === status) && (!q || e.fields.some(f => formatValue(f, r[f.id], names).toLowerCase().includes(q.toLowerCase()))));
  const add = canAdd && <Button variant="primary" onClick={() => (form ? go(`/${form.id}`) : setAdding(true))}><Plus size={16} aria-hidden />New {e.name.toLowerCase()}</Button>;
  const view = (id: string) => (detail ? go(`/${detail.id}/${id}`) : setOpen(id));
  return (
    <div className="space-y-4" data-list={entity}>
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-48 flex-1 sm:max-w-xs"><span className="sr-only">Search</span><Search size={16} className="absolute left-3 top-2.5 text-slate-400" aria-hidden /><input className={`${control} pl-9`} placeholder={`Search ${e.plural.toLowerCase()}`} value={q} onChange={x => setQ(x.target.value)} /></label>
        {w && <select aria-label="Status" className={`${control} !w-auto`} value={status} onChange={x => setStatus(x.target.value)}><option value="">Any status</option>{w.states.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select>}
        <div className="ml-auto">{add}</div>
      </div>
      {!shown.length ? <EmptyState title={rows.length ? 'Nothing matches' : `No ${e.plural.toLowerCase()} yet`} text={rows.length ? 'Try a different search or status.' : undefined} /> : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600"><tr>{cols.map(c => <th key={c.id} className={`px-4 py-2.5 font-medium ${['number', 'integer'].includes(c.type) ? 'text-right' : ''}`}>{c.label}</th>)}{w && <th className="px-4 py-2.5 font-medium">Status</th>}<th className="px-4 py-2.5"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody className="divide-y divide-slate-100">{shown.map(r => (
              <tr key={r.id} className="hover:bg-slate-50" data-row={r.id}>
                {cols.map(c => <td key={c.id} className={`max-w-64 truncate px-4 py-3 ${['number', 'integer'].includes(c.type) ? 'text-right tabular-nums' : ''} ${c.id === e.titleField ? 'font-medium' : ''}`}>{formatValue(c, r[c.id], names)}</td>)}
                {w && <td className="px-4 py-3"><StatusBadge entity={entity} status={r.status} /></td>}
                <td className="px-4 py-2"><div className="flex justify-end gap-2"><WorkflowActions entity={entity} record={r} /><Button data-open onClick={() => view(r.id)}>View</Button></div></td>
              </tr>))}</tbody>
          </table>
        </div>)}
      {open && <Modal title={e.name} onClose={() => setOpen(null)}><EntityDetail entity={entity} id={open} onGone={() => setOpen(null)} /></Modal>}
      {adding && <Modal title={`New ${e.name.toLowerCase()}`} onClose={() => setAdding(false)}><EntityForm entity={entity} onDone={() => setAdding(false)} /></Modal>}
    </div>
  );
}

export function EntityDetail({ entity, id, onGone }: { entity: EntityId; id: string; onGone?: () => void }) {
  const { user } = useSession(); const toast = useToast(); const names = useNames(entity); const { data, loading, error } = useRecord(entity, id);
  const [editing, setEditing] = useState(false); const [sure, setSure] = useState(false);
  const e = entityOf(meta, entity); const r = data as unknown as Rec | undefined;
  if (loading || !names.ready) return <Loading />;
  if (error || !r) return <ErrorNote text={error ?? 'Not found'} />;
  if (editing) return <EntityForm entity={entity} record={r} onDone={() => setEditing(false)} onCancel={() => setEditing(false)} />;
  const can = (a: 'update' | 'delete') => allowed(meta, user, entity, a, r) && isEditable(meta, entity, r);
  const remove = async () => { try { await client.remove(entity, id); toast(`${e.name} deleted`); onGone?.(); } catch (x) { toast(messageOf(x), true); setSure(false); } };
  return (
    <div className="space-y-5" data-detail={entity}>
      {workflowOf(meta, entity) && <StatusBadge entity={entity} status={r.status} />}
      <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">{e.fields.map(f => <div key={f.id} className={f.type === 'longtext' ? 'sm:col-span-2' : ''}><dt className="text-xs text-slate-500">{f.label}</dt><dd className="mt-0.5 whitespace-pre-wrap break-words text-sm">{formatValue(f, r[f.id], names)}</dd></div>)}</dl>
      <div className="flex flex-wrap gap-2 empty:hidden">
        <WorkflowActions entity={entity} record={r} />
        {can('update') && <Button onClick={() => setEditing(true)}>Edit</Button>}
        {can('delete') && (sure ? <><Button variant="danger" onClick={remove}>Yes, delete</Button><Button onClick={() => setSure(false)}>Keep it</Button></> : <Button variant="danger" onClick={() => setSure(true)}>Delete</Button>)}
      </div>
    </div>
  );
}

/** Detail screen body: reads the record id from the address and goes back to the list. */
export function DetailScreen({ entity }: { entity: EntityId }) {
  const { id = '' } = useParams(); const go = useNavigate(); const { user } = useSession();
  const list = screenFor(entity, 'list', user.role); const back = () => go(list ? `/${list.id}` : '/');
  return <div className="space-y-4"><Button onClick={back}><ArrowLeft size={16} aria-hidden />Back</Button><Card><EntityDetail entity={entity} id={id} onGone={back} /></Card></div>;
}

/** Form screen body: opens the new record, or the list, once saved. */
export function FormScreen({ entity }: { entity: EntityId }) {
  const go = useNavigate(); const { user } = useSession();
  const detail = screenFor(entity, 'detail', user.role), list = screenFor(entity, 'list', user.role);
  return <Card className="max-w-2xl"><EntityForm entity={entity} onDone={r => go(detail ? `/${detail.id}/${r.id}` : list ? `/${list.id}` : '/')} /></Card>;
}

/** Overview of one entity: a total, plus a count for each workflow status. */
export function EntitySummary({ entity }: { entity: EntityId }) {
  const { data, error } = useList(entity); const e = entityOf(meta, entity); const w = workflowOf(meta, entity);
  if (error) return <ErrorNote text={error} />;
  if (!data) return <Loading />;
  const rows = data as unknown as Rec[];
  return <div className="grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-4"><StatCard label={`All ${e.plural.toLowerCase()}`} value={rows.length} />{w?.states.map(s => <StatCard key={s.id} label={s.label} value={rows.filter(r => r.status === s.id).length} />)}</div>;
}
