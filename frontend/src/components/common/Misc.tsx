import type { ReactNode } from 'react';
import { FlaskConical } from 'lucide-react';
import { DATA_MODE } from '@/api';
import { cx } from '@/utils/format';
import type { ConnectionState } from '@/types';
import { connectionLabel, riskColor } from '@/utils/labels';

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx('font-mono text-[0.92em] text-ink', className)}>{children}</span>;
}

/** Signale explicitement que les données affichées sont simulées (mode Mock). */
export function MockNotice({ compact, className }: { compact?: boolean; className?: string }) {
  if (DATA_MODE !== 'mock') return null;
  if (compact)
    return (
      <span className={cx('inline-flex items-center gap-1 rounded-md bg-watch-soft px-2 py-0.5 text-[11px] font-medium text-watch ring-1 ring-inset ring-watch/30', className)} title="Données simulées localement — non produites par le backend JARVIS">
        <FlaskConical className="h-3 w-3" aria-hidden />
        Données simulées
      </span>
    );
  return (
    <div className={cx('flex items-start gap-2 rounded-lg border border-watch/30 bg-watch-soft px-3 py-2 text-xs text-watch', className)} role="note">
      <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <p>
        <strong className="font-semibold">Mode Mock — données de développement simulées.</strong> Ces valeurs proviennent du simulateur local du
        frontend et ne constituent pas des résultats produits par JARVIS.
      </p>
    </div>
  );
}

const connTone: Record<ConnectionState, string> = {
  idle: 'bg-ink-faint',
  connecting: 'bg-watch animate-pulse-dot',
  connected: 'bg-ok',
  reconnecting: 'bg-watch animate-pulse-dot',
  disconnected: 'bg-critical',
  finished: 'bg-jarvis',
};

export function ConnectionDot({ state, withLabel = true }: { state: ConnectionState; withLabel?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs text-ink-muted" role="status" aria-live="polite">
      <span className={cx('h-2 w-2 rounded-full', connTone[state])} aria-hidden />
      <span className={withLabel ? '' : 'sr-only'}>Flux : {connectionLabel[state]}</span>
    </span>
  );
}

export function ScoreBar({ value, max = 1, tone, label }: { value: number; max?: number; tone?: string; label?: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const color = tone ?? (pct >= 85 ? riskColor.critical : pct >= 65 ? riskColor.high : pct >= 40 ? riskColor.moderate : riskColor.low);
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-panel-line" role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-label={label ?? 'Score'}>
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
      </div>
      <span className="font-mono text-xs tabular-nums text-ink">{max === 1 ? value.toFixed(2).replace('.', ',') : Math.round(value)}</span>
    </div>
  );
}

export function DefinitionList({ items, className }: { items: { label: string; value: ReactNode }[]; className?: string }) {
  return (
    <dl className={cx('grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2', className)}>
      {items.map((it) => (
        <div key={it.label} className="min-w-0">
          <dt className="text-[11px] uppercase tracking-wide text-ink-muted">{it.label}</dt>
          <dd className="mt-0.5 break-words text-sm text-ink">{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h3 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wider text-ink-muted first:mt-0">{children}</h3>;
}
