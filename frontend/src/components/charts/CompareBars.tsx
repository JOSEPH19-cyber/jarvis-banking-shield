import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axisProps, ChartTooltip, chartColors } from './theme';

export function CompareBars({ data, height = 240, formatter, ariaLabel }: { data: { name: string; reactive: number; proactive: number }[]; height?: number; formatter?: (v: number) => string; ariaLabel: string }) {
  return (
    <div role="img" aria-label={ariaLabel} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }} barGap={4}>
          <CartesianGrid stroke={chartColors.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="name" {...axisProps} interval={0} />
          <YAxis {...axisProps} tickFormatter={formatter} width={52} />
          <Tooltip content={<ChartTooltip formatter={formatter} />} cursor={{ fill: 'rgb(var(--c-ink) / 0.05)' }} />
          <Legend wrapperStyle={{ fontSize: 12, color: chartColors.muted }} iconType="circle" iconSize={8} />
          <Bar dataKey="reactive" name="A · Défense réactive" fill={chartColors.muted} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="proactive" name="B · JARVIS proactif" fill={chartColors.jarvis} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
