import type { TooltipProps } from 'recharts';

export const chartColors = {
  grid: '#1E3350',
  axis: '#64748B',
  primary: '#2563EB',
  jarvis: '#22D3EE',
  ok: '#22C55E',
  watch: '#EAB308',
  high: '#F97316',
  critical: '#EF4444',
  muted: '#94A3B8',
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
