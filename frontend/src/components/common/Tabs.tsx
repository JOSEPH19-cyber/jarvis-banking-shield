import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cx } from '@/utils/format';

interface Tab<K extends string> {
  key: K;
  label: ReactNode;
  count?: number;
}

/** Onglets accessibles (rôles ARIA, flèches gauche/droite). */
export function Tabs<K extends string>({ tabs, value, onChange, label }: { tabs: Tab<K>[]; value: K; onChange: (k: K) => void; label: string }) {
  const id = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const n = (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    onChange(tabs[n].key);
    refs.current[n]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-lg border border-panel-line bg-panel p-1">
      {tabs.map((t, i) => {
        const active = t.key === value;
        return (
          <button
            key={t.key}
            ref={(el) => (refs.current[i] = el)}
            id={`${id}-${t.key}`}
            role="tab"
            type="button"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onKeyDown={(e) => onKey(e, i)}
            onClick={() => onChange(t.key)}
            className={cx(
              'inline-flex items-center gap-2 whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition-colors',
              active ? 'bg-panel-raised text-ink' : 'text-ink-muted hover:text-ink',
            )}
          >
            {t.label}
            {t.count != null && <span className="rounded bg-night px-1.5 font-mono text-[11px] text-ink-muted">{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
