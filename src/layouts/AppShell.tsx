import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import clsx from 'clsx';
import { Activity, LogOut, MoreHorizontal, Moon, RefreshCw, Sun, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import AccentSync from '../components/AccentSync';
import { usePWA } from '../hooks/usePWA';
import { unreadCount } from '../services/communication';
import { exitViewAs, getViewAs } from '../utils/viewAs';

export interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
  badge?: 'messages';
  /** rótulo curto para a barra inferior do celular */
  short?: string;
}

export function Logo({ light }: { light?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span className="rounded-xl bg-brand-500 p-1.5 text-on-brand" aria-hidden>
        <Activity size={20} />
      </span>
      <span className={clsx('font-display text-3xl tracking-wide', light ? 'text-white' : '')}>
        Run<span className="text-brand-500">Coach</span>
      </span>
    </div>
  );
}

export function AppShell({ items, roleLabel, mobileTabs, centerTab, wide }: { items: NavItem[]; roleLabel: string; mobileTabs?: string[]; centerTab?: string; wide?: boolean }) {
  const { profile, signOut, session } = useAuth();
  const { theme, toggle } = useTheme();
  const { updateAvailable, applyUpdate } = usePWA();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname]);

  useEffect(() => {
    const uid = session?.user.id;
    if (!uid) return;
    let alive = true;
    const load = () => unreadCount(uid).then((n) => alive && setUnread(n));
    load();
    const id = setInterval(load, 60000);
    window.addEventListener('focus', load);
    return () => {
      alive = false;
      clearInterval(id);
      window.removeEventListener('focus', load);
    };
  }, [session?.user.id, location.pathname]);

  const renderLink = (it: NavItem, compact = false) => (
    <NavLink
      key={it.to}
      to={it.to}
      end={it.end}
      className={({ isActive }) =>
        clsx(
          compact
            ? 'flex flex-col items-center gap-[3px] text-[11px]'
            : 'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors',
          isActive
            ? compact
              ? 'font-bold text-brand-600 dark:text-brand-400'
              : 'bg-brand-500 text-on-brand shadow'
            : compact
              ? 'text-gray-500 dark:text-gray-400'
              : 'text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'
        )
      }
    >
      <span className="relative">
        {it.icon}
        {it.badge === 'messages' && unread > 0 && (
          <span className="absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white" aria-label={`${unread} mensagens não lidas`}>
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </span>
      {compact ? (it.short ?? it.label) : it.label}
    </NavLink>
  );

  const sidebar = (
    <div className="flex h-full flex-col gap-1 p-4">
      <div className="mb-4 px-1">
        <Logo />
        <p className="mt-1 text-xs font-medium uppercase tracking-wide text-gray-400">{roleLabel}</p>
      </div>
      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto" aria-label="Menu principal">
        {items.map((i) => renderLink(i))}
      </nav>
      <div className="mt-3 border-t border-gray-200 pt-3 dark:border-gray-800">
        <p className="truncate px-1 text-sm font-semibold">{profile?.full_name}</p>
        <p className="truncate px-1 text-xs text-gray-500">{profile?.email}</p>
        <div className="mt-2 flex gap-2">
          <button onClick={toggle} className="btn btn-secondary btn-sm flex-1" aria-label="Alternar tema claro/escuro">
            {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            {theme === 'dark' ? 'Claro' : 'Escuro'}
          </button>
          <button onClick={() => void signOut()} className="btn btn-secondary btn-sm flex-1">
            <LogOut size={14} /> Sair
          </button>
        </div>
      </div>
    </div>
  );

  const tabs = mobileTabs ? mobileTabs.map((p) => items.find((i) => i.to === p)).filter((i): i is NavItem => !!i) : [];
  const center = centerTab ? items.find((i) => i.to === centerTab) : undefined;

  const viewAs = getViewAs();
  return (
    <div className={clsx('min-h-screen', viewAs && 'pt-10')}>
      <AccentSync />
      {viewAs && (
        <div className="fixed inset-x-0 top-0 z-[70] flex h-10 items-center justify-center gap-3 bg-yellow-400 px-3 text-sm font-semibold text-gray-900" role="status">
          <span className="truncate">Vendo como {viewAs.name || viewAs.email} · somente leitura</span>
          <button onClick={exitViewAs} className="shrink-0 rounded-lg bg-gray-900 px-3 py-1 text-xs font-bold text-white">Sair da visão</button>
        </div>
      )}
      {/* Desktop */}
      <aside className={clsx('fixed bottom-0 left-0 hidden w-64 border-r border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 lg:block', viewAs ? 'top-10' : 'top-0')}>{sidebar}</aside>

      {/* Mobile: folha "Mais" */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Mais opções">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[85%] overflow-y-auto rounded-t-[28px] border-t border-gray-200 bg-white px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-3 shadow-xl dark:border-gray-800 dark:bg-gray-900">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-gray-300 dark:bg-gray-700" aria-hidden />
            <div className="mb-3 flex items-center justify-between">
              <div className="min-w-0">
                <p className="truncate font-display text-[28px] leading-none">{profile?.full_name}</p>
                <p className="truncate text-xs text-gray-500">{profile?.email}</p>
              </div>
              <button onClick={() => setOpen(false)} aria-label="Fechar" className="rounded-full p-2 hover:bg-gray-100 dark:hover:bg-gray-800"><X size={20} /></button>
            </div>
            <nav className="grid grid-cols-3 gap-2" aria-label="Todas as seções">
              {items.map((it) => (
                <NavLink key={it.to} to={it.to} end={it.end}
                  className={({ isActive }) => clsx('relative flex h-[92px] flex-col items-center justify-center gap-2 rounded-2xl border p-3 text-center text-xs font-semibold [&_svg]:text-brand-600 dark:[&_svg]:text-brand-400',
                    isActive ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300' : 'border-gray-200 bg-gray-50 text-gray-800 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100')}>
                  <span className="relative">{it.icon}
                    {it.badge === 'messages' && unread > 0 && <span className="absolute -right-2.5 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">{unread > 9 ? '9+' : unread}</span>}
                  </span>
                  {it.label}
                </NavLink>
              ))}
            </nav>
            <div className="mt-4 flex gap-2.5">
              <button onClick={toggle} className="btn btn-secondary flex-1">{theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}{theme === 'dark' ? 'Tema claro' : 'Tema escuro'}</button>
              <button onClick={() => void signOut()} className="btn btn-secondary flex-1"><LogOut size={16} /> Sair</button>
            </div>
          </div>
        </div>
      )}

      {updateAvailable && (
        <div className="bg-brand-600 px-4 py-2 text-center text-sm font-medium text-on-brand lg:pl-64">
          Nova versão do RunCoach disponível.{' '}
          <button className="inline-flex items-center gap-1 font-bold underline" onClick={applyUpdate}>
            <RefreshCw size={14} /> Atualizar agora
          </button>
        </div>
      )}

      <main className={clsx('px-4 py-5 sm:px-6 lg:pl-72 lg:pr-8 lg:py-8', tabs.length > 0 && 'pb-32 lg:pb-8')}>
        <div className={clsx('mx-auto', wide ? 'max-w-[1500px]' : 'max-w-6xl')}>
          <Outlet />
        </div>
      </main>

      {/* Mobile: barra inferior */}
      {tabs.length > 0 && (
        <nav className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 grid h-[68px] grid-cols-5 items-center rounded-[34px] border border-gray-200 bg-white/95 text-center shadow-xl backdrop-blur dark:border-gray-800 dark:bg-[#1D242D] lg:hidden" aria-label="Navegação principal">
          {tabs.slice(0, Math.ceil(tabs.length / 2)).map((t) => renderLink(t, true))}
          {center && (
            <NavLink to={center.to} aria-label={center.label} className="flex justify-center">
              <span className="-mt-[26px] flex h-16 w-16 items-center justify-center rounded-full border-[5px] border-gray-50 bg-brand-500 text-on-brand dark:border-gray-950">{center.icon}</span>
            </NavLink>
          )}
          {tabs.slice(Math.ceil(tabs.length / 2)).map((t) => renderLink(t, true))}
          <button onClick={() => setOpen(true)} className="relative flex flex-col items-center gap-[3px] text-[11px] font-medium text-gray-500 dark:text-gray-400" aria-label="Mais opções">
            <span className="relative"><MoreHorizontal size={22} />{unread > 0 && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-red-600" />}</span>
            Mais
          </button>
        </nav>
      )}
    </div>
  );
}
