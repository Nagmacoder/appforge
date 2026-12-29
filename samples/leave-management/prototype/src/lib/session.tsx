import { createContext, useContext, useState, type ReactElement, type ReactNode } from 'react';
import { meta } from '../generated/meta';
import { users } from '../generated/seed';
import { setActor } from './client';
import type { AppUser } from './data';

const first = users.find(u => u.role === new URLSearchParams(location.search).get('role')) ?? users[0]!;
setActor(first);
const Ctx = createContext<{ user: AppUser; switchUser: (id: string) => void }>({ user: first, switchUser: () => {} });
export const useSession = () => useContext(Ctx);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser>(first);
  const switchUser = (id: string) => { const u = users.find(x => x.id === id)!; setActor(u); setUser(u); };
  return <Ctx.Provider value={{ user, switchUser }}><div key={user.id}>{children}</div></Ctx.Provider>;
}

export function SessionBar() {
  const { user, switchUser } = useSession();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 bg-slate-900 px-4 py-2 text-xs text-slate-200">
      <label className="flex items-center gap-2">Preview as
        <select data-testid="role-switcher" className="rounded bg-slate-700 px-2 py-1 text-white" value={user.id} onChange={e => switchUser(e.target.value)}>
          {users.map(u => <option key={u.id} value={u.id}>{u.name} ({meta.roles.find(r => r.id === u.role)?.name})</option>)}
        </select>
      </label>
      <span className="text-slate-400">Prototype: sign-in is simulated and data resets on reload.</span>
    </div>
  );
}
export const adminScreens: { path: string; name: string; element: ReactElement }[] = [];
