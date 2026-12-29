import { createContext, useContext, useEffect, useState, type FormEvent, type ReactElement, type ReactNode } from 'react';
import { meta } from '../generated/meta';
import { Button, Card, EmptyState, ErrorNote, Loading, Modal, Page, messageOf } from '../ui/kit';
import { call, login, me, setCsrf, whenSignedOut } from './client';
import { useLoad, type AppUser } from './data';
import { AppError } from './runtime';

const Ctx = createContext<{ user: AppUser; signOut: () => void } | null>(null);
export const useSession = () => { const s = useContext(Ctx); if (!s) throw new Error('No session'); return s; };

export function SessionProvider({ children }: { children: ReactNode }) {
  const [s, set] = useState<{ user: AppUser | null; loading: boolean; error?: string }>({ user: null, loading: true });
  useEffect(() => {
    whenSignedOut(() => set({ user: null, loading: false }));
    me().then(r => { setCsrf(r.csrf); set({ user: r.user, loading: false }); }, e => set({ user: null, loading: false, error: e instanceof AppError && e.status === 401 ? undefined : messageOf(e) }));
  }, []);
  const signOut = () => { void call('logout').catch(() => {}).then(() => { setCsrf(''); set({ user: null, loading: false }); }); };
  if (s.loading) return <Loading />;
  if (!s.user) return <SignIn problem={s.error} done={(user, csrf) => { setCsrf(csrf); set({ user, loading: false }); }} />;
  return <Ctx.Provider value={{ user: s.user, signOut }}><div key={s.user.id}>{children}</div></Ctx.Provider>;
}

const input = 'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm';
function SignIn({ done, problem }: { done: (u: AppUser, csrf: string) => void; problem?: string }) {
  const [error, setError] = useState(problem ?? ''); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = new FormData(e.currentTarget); setBusy(true); setError('');
    try { const r = await login(String(f.get('email')), String(f.get('password'))); done(r.user, r.csrf); } catch (x) { setError(messageOf(x)); setBusy(false); }
  };
  return (
    <main className="grid min-h-screen place-items-center p-4"><Card className="w-full max-w-sm">
      <h1 className="text-xl font-semibold">{meta.name}</h1><p className="mb-5 mt-1 text-sm text-slate-600">Sign in to continue.</p>
      <form onSubmit={submit} className="space-y-4">
        {error && <ErrorNote text={error} />}
        <label className="block space-y-1 text-sm font-medium"><span>Email address</span><input className={input} name="email" type="email" autoComplete="username" required /></label>
        <label className="block space-y-1 text-sm font-medium"><span>Password</span><input className={input} name="password" type="password" autoComplete="current-password" required /></label>
        <Button type="submit" variant="primary" className="w-full" disabled={busy}>Sign in</Button>
      </form></Card></main>
  );
}

export function SessionBar() {
  const { user, signOut } = useSession();
  return <div className="flex items-center justify-end gap-4 border-b border-slate-200 bg-white px-4 py-2 text-sm"><span>{user.name} <span className="text-slate-500">({meta.roles.find(r => r.id === user.role)?.name})</span></span><Button onClick={signOut}>Sign out</Button></div>;
}

interface Account extends AppUser { active: boolean }
function People() {
  const people = useLoad(() => call<Account[]>('listUsers'), 'accounts'); const [edit, setEdit] = useState<Account | 'new' | null>(null); const [error, setError] = useState('');
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = new FormData(e.currentTarget); const pw = String(f.get('password') ?? ''); setError('');
    const b = { name: String(f.get('name')), role: String(f.get('role')) };
    try {
      if (edit === 'new') await call('createUser', { body: { ...b, email: String(f.get('email')), password: pw } });
      else if (edit) await call('updateUser', { params: { id: edit.id }, body: { ...b, active: f.get('active') === 'on', ...(pw && { password: pw }) } });
      setEdit(null); people.reload();
    } catch (x) { setError(x instanceof AppError && x.fields ? Object.values(x.fields).join('. ') : messageOf(x)); }
  };
  const p = edit && edit !== 'new' ? edit : null;
  return (
    <Page title="People" text="Who can sign in, and what they can do." actions={<Button variant="primary" onClick={() => { setError(''); setEdit('new'); }}>Add person</Button>}>
      {people.error && <ErrorNote text={people.error} />}{people.loading && <Loading />}
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-slate-600"><tr>{['Name', 'Email', 'Role', 'Can sign in', ''].map(h => <th key={h} className="px-4 py-2.5 font-medium">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">{people.data?.map(u => <tr key={u.id}><td className="px-4 py-3 font-medium">{u.name}</td><td className="px-4 py-3">{u.email}</td><td className="px-4 py-3">{meta.roles.find(r => r.id === u.role)?.name}</td><td className="px-4 py-3">{u.active ? 'Yes' : 'No'}</td><td className="px-4 py-2 text-right"><Button onClick={() => { setError(''); setEdit(u); }}>Edit</Button></td></tr>)}</tbody></table></div>
      {edit && <Modal title={p ? `Edit ${p.name}` : 'Add person'} onClose={() => setEdit(null)}><form onSubmit={save} className="space-y-4">
        {error && <ErrorNote text={error} />}
        <label className="block space-y-1 text-sm font-medium"><span>Name</span><input className={input} name="name" defaultValue={p?.name} required /></label>
        {!p && <label className="block space-y-1 text-sm font-medium"><span>Email address</span><input className={input} name="email" type="email" required /></label>}
        <label className="block space-y-1 text-sm font-medium"><span>Role</span><select className={input} name="role" defaultValue={p?.role ?? meta.roles[0]!.id}>{meta.roles.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
        <label className="block space-y-1 text-sm font-medium"><span>{p ? 'New password (leave empty to keep the current one)' : 'Password (at least 12 characters)'}</span><input className={input} name="password" type="password" autoComplete="new-password" minLength={12} required={!p} /></label>
        {p && <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="active" defaultChecked={p.active} />Can sign in</label>}
        <Button type="submit" variant="primary">Save</Button></form></Modal>}
    </Page>
  );
}
interface Entry { id: string; at: string; actorId: string | null; action: string; entity: string; recordId: string | null; before: unknown; after: unknown }
function Audit() {
  const log = useLoad(() => call<Entry[]>('audit'), 'audit'); const people = useLoad(() => call<Account[]>('listUsers'), 'accounts');
  return (
    <Page title="Activity log" text="The latest 200 changes. Entries cannot be edited or removed.">
      {log.error && <ErrorNote text={log.error} />}{log.loading && <Loading />}{log.data?.length === 0 && <EmptyState title="Nothing recorded yet" />}
      <Card>{log.data?.map(x => <details key={x.id} className="border-b border-slate-100 py-2 text-sm last:border-0"><summary className="cursor-pointer"><span className="tabular-nums text-slate-500">{new Date(x.at).toLocaleString()}</span> {people.data?.find(p => p.id === x.actorId)?.name ?? 'System'}: {x.action} ({meta.entities.find(e => e.id === x.entity)?.name ?? x.entity})</summary><pre className="mt-2 overflow-x-auto rounded bg-slate-50 p-3 text-xs">{JSON.stringify({ before: x.before, after: x.after }, null, 2)}</pre></details>)}</Card>
    </Page>
  );
}
export const adminScreens: { path: string; name: string; element: ReactElement }[] = [{ path: '/admin/people', name: 'People', element: <People /> }, { path: '/admin/activity', name: 'Activity log', element: <Audit /> }];
