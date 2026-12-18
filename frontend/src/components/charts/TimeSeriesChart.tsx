import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axisProps, ChartTooltip, chartColors } from './theme';

export interface SeriesDef {
  key: string;
  name: string;
  color: string;
}

interface Props<T> {
  data: T[];
  xKey: keyof T & string;
  series: SeriesDef[];
  height?: number;
  xFormatter?: (v: string) => string;
  yFormatter?: (v: number) => string;
  ariaLabel: string;
}

export function TimeSeriesChart<T>({ data, xKey, series, height = 240, xFormatter, yFormatter, ariaLabel }: Props<T>) {
  return (
    <div role="img" aria-label={ariaLabel} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`g-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={0.35} />
                <stop offset="100%" stopColor={s.color} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid stroke={chartColors.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey={xKey} {...axisProps} tickFormatter={xFormatter} minTickGap={24} />
          <YAxis {...axisProps} tickFormatter={yFormatter} width={44} allowDecimals={false} />
          <Tooltip content={<ChartTooltip formatter={yFormatter} />} labelFormatter={xFormatter} />
          <Legend wrapperStyle={{ fontSize: 12, color: chartColors.muted }} iconType="circle" iconSize={8} />
          {series.map((s) => (
            <Area key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} fill={`url(#g-${s.key})`} isAnimationActive={false} />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
