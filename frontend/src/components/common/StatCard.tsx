import type { ReactNode } from 'react';
import { cx } from '@/utils/format';
import type { Tone } from './Badge';

const accent: Record<Tone, string> = {
  neutral: 'text-ink-muted bg-panel-raised',
  ok: 'text-ok bg-ok-soft',
  watch: 'text-watch bg-watch-soft',
  high: 'text-high bg-high-soft',
  critical: 'text-critical bg-critical-soft',
  jarvis: 'text-jarvis bg-jarvis-soft',
  primary: 'text-primary-ink bg-primary-soft',
};

interface StatCardProps {
  label: string;
  value: ReactNode;
  icon?: ReactNode;
  tone?: Tone;
  hint?: ReactNode;
  loading?: boolean;
}

export function StatCard({ label, value, icon, tone = 'neutral', hint, loading }: StatCardProps) {
  return (
    <div className="min-w-0 rounded-xl border border-panel-line bg-panel p-4 shadow-panel">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">{label}</p>
        {icon && <span className={cx('grid h-8 w-8 shrink-0 place-items-center rounded-lg', accent[tone])} aria-hidden>{icon}</span>}
      </div>
      {loading ? (
        <div className="mt-2 h-7 w-20 animate-pulse rounded bg-panel-raised" />
      ) : (
        <p className="mt-1 truncate font-mono text-2xl font-semibold tabular-nums text-ink">{value}</p>
      )}
      {hint && <p className="mt-1 truncate text-xs text-ink-muted">{hint}</p>}
    </div>
  );
}
