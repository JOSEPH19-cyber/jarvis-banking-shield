import type { TooltipProps } from 'recharts';

export const chartColors = {
  // Variables CSS : les graphiques suivent automatiquement le mode clair / sombre
  grid: 'rgb(var(--c-panel-line))',
  axis: 'rgb(var(--c-ink-faint))',
  primary: 'rgb(var(--c-brand-grey))',
  jarvis: 'rgb(var(--c-jarvis))',
  ok: 'rgb(var(--c-ok))',
  watch: 'rgb(var(--c-watch))',
  high: 'rgb(var(--c-high))',
  critical: 'rgb(var(--c-critical))',
  muted: 'rgb(var(--c-ink-muted))',
};

export const axisProps = {
  stroke: chartColors.axis,
  tick: { fill: chartColors.muted, fontSize: 11 },
  tickLine: false,
  axisLine: { stroke: chartColors.grid },
};

export function ChartTooltip({ active, payload, label, formatter }: TooltipProps<number, string> & { formatter?: (v: number) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-panel-line bg-night/95 px-3 py-2 text-xs shadow-xl">
      {label != null && <p className="mb-1 font-mono text-ink-muted">{label}</p>}
      {payload.map((p) => (
        <p key={String(p.dataKey)} className="flex items-center gap-2 text-ink">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} aria-hidden />
          {p.name} : <span className="font-mono">{formatter ? formatter(Number(p.value)) : p.value}</span>
        </p>
      ))}
    </div>
  );
}
