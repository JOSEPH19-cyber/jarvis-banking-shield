import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { RiskLevel } from '@/types';
import { riskColor, riskLabel, riskOrder } from '@/utils/labels';
import { formatNumber } from '@/utils/format';
import { ChartTooltip } from './theme';

export function RiskDonut({ distribution }: { distribution: Record<RiskLevel, number> }) {
  const data = riskOrder.map((r) => ({ key: r, name: riskLabel[r], value: distribution[r] }));
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="relative h-40 w-40 shrink-0" role="img" aria-label={`Répartition des niveaux de risque : ${data.map((d) => `${d.name} ${d.value}`).join(', ')}`}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius={48} outerRadius={70} paddingAngle={2} stroke="none" isAnimationActive={false}>
              {data.map((d) => (
                <Cell key={d.key} fill={riskColor[d.key]} />
              ))}
            </Pie>
            <Tooltip content={<ChartTooltip />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="font-mono text-lg font-semibold">{formatNumber(total)}</p>
            <p className="text-[10px] uppercase tracking-wide text-ink-muted">comptes</p>
          </div>
        </div>
      </div>
      <ul className="w-full space-y-1.5 text-sm">
        {data.map((d) => (
          <li key={d.key} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-ink-muted">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: riskColor[d.key] }} aria-hidden />
              {d.name}
            </span>
            <span className="font-mono tabular-nums">{formatNumber(d.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
