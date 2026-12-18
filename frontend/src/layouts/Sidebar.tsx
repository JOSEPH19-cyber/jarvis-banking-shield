import { NavLink } from 'react-router-dom';
import { ShieldHalf, X } from 'lucide-react';
import { navGroups } from '@/routes/nav';
import { cx } from '@/utils/format';

export function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid h-9 w-9 place-items-center rounded-lg bg-jarvis-soft text-jarvis ring-1 ring-inset ring-jarvis/30">
        <ShieldHalf className="h-5 w-5" aria-hidden />
      </span>
      <div className="leading-tight">
        <p className="text-sm font-bold tracking-wide text-ink">JARVIS</p>
        <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-ink-muted">Banking Shield</p>
      </div>
    </div>
  );
}

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <>
      <div className={cx('fixed inset-0 z-40 bg-night/70 lg:hidden', open ? 'block' : 'hidden')} onClick={onClose} aria-hidden />
      <aside
        id="sidebar"
        className={cx(
          'fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-panel-line bg-night-950 transition-transform lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
        aria-label="Navigation principale"
      >
        <div className="flex h-16 items-center justify-between px-4">
          <Brand />
          <button type="button" className="rounded-md p-1.5 text-ink-muted hover:text-ink lg:hidden" onClick={onClose} aria-label="Fermer le menu">
            <X className="h-5 w-5" />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 pb-4">
          {navGroups.map((g) => (
            <div key={g.label} className="mt-4 first:mt-1">
              <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">{g.label}</p>
              <ul className="space-y-0.5">
                {g.items.map((it) => (
                  <li key={it.to}>
                    <NavLink
                      to={it.to}
                      end={it.to === '/'}
                      onClick={onClose}
                      className={({ isActive }) =>
                        cx(
                          'group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors',
                          isActive ? 'bg-panel text-ink ring-1 ring-inset ring-panel-line' : 'text-ink-muted hover:bg-panel/60 hover:text-ink',
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <it.icon className={cx('h-4 w-4 shrink-0', isActive ? 'text-jarvis' : 'text-ink-faint group-hover:text-ink-muted')} aria-hidden />
                          <span className="truncate">{it.label}</span>
                          {it.priority && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-jarvis" aria-label="Fonctionnalité signature" />}
                        </>
                      )}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <p className="border-t border-panel-line px-4 py-3 text-[11px] leading-relaxed text-ink-faint">
          Prototype Hackathon. <br />
          Anticiper la menace. Protéger le client. Préserver la banque.
        </p>
      </aside>
    </>
  );
}
