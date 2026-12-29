import { Component, useState, type ReactNode } from 'react';
import { Menu, X } from 'lucide-react';
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { meta } from './generated/meta';
import { pages } from './generated/screens';
import { adminScreens, SessionBar, useSession } from './lib/session';
import { EmptyState } from './ui/kit';

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <div data-testid="page-crash"><EmptyState title="This page hit a problem" text="Reload the page to try again." /></div>
      : this.props.children;
  }
}

export function App() {
  const { user } = useSession();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const mine = meta.screens.filter(s => s.roles.includes(user.role));
  const nav = mine.filter(s => s.type !== 'detail');
  const admin = meta.roles.find(r => r.id === user.role)?.isAdmin ? adminScreens : [];
  const link = ({ isActive }: { isActive: boolean }) =>
    `block rounded-md px-3 py-2 text-sm ${isActive ? 'bg-accent-soft font-medium text-accent' : 'text-slate-600 hover:bg-slate-100'}`;
  return (
    <div className="flex min-h-screen flex-col">
      <SessionBar />
      <div className="flex flex-1 flex-col md:flex-row">
        <aside className="border-b border-slate-200 bg-white p-4 md:w-60 md:shrink-0 md:border-b-0 md:border-r">
          <div className="flex items-center justify-between">
            <p className="px-3 font-semibold">{meta.name}</p>
            <button className="p-2 md:hidden" onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open}>{open ? <X size={18} /> : <Menu size={18} />}</button>
          </div>
          <nav className={`mt-4 space-y-1 ${open ? '' : 'hidden'} md:block`} onClick={() => setOpen(false)}>
            {nav.map(s => <NavLink key={s.id} to={`/${s.id}`} className={link}>{s.name}</NavLink>)}
            {admin.length > 0 && <p className="px-3 pt-4 text-xs text-slate-500">Administration</p>}
            {admin.map(s => <NavLink key={s.path} to={s.path} className={link}>{s.name}</NavLink>)}
          </nav>
        </aside>
        <main className="min-w-0 flex-1 p-4 md:p-8">
          <ErrorBoundary key={pathname + user.id}>
            <Routes>
              {mine.map(s => { const P = pages[s.id]; return <Route key={s.id} path={s.type === 'detail' ? `/${s.id}/:id` : `/${s.id}`} element={<div data-screen={s.id}><P /></div>} />; })}
              {admin.map(s => <Route key={s.path} path={s.path} element={s.element} />)}
              <Route path="*" element={<Navigate to={`/${nav[0]?.id ?? ''}`} replace />} />
            </Routes>
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
