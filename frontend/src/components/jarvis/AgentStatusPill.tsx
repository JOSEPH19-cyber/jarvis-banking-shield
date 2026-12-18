import { BrainCircuit } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api';
import { qk } from '@/api/queryKeys';
import { agentStatusLabel, phaseLabel } from '@/utils/labels';
import { cx } from '@/utils/format';

export function AgentStatusPill() {
  const q = useQuery({ queryKey: qk.system, queryFn: () => api.getSystemStatus(), refetchInterval: 8000 });
  const st = q.data?.agent.status ?? 'idle';
  const tone =
    st === 'active' ? 'text-jarvis ring-jarvis/30 bg-jarvis-soft' : st === 'degraded' ? 'text-watch ring-watch/30 bg-watch-soft' : st === 'offline' ? 'text-critical-ink ring-critical/40 bg-critical-soft' : 'text-ink-muted ring-panel-line bg-panel-raised';
  return (
    <span className={cx('inline-flex items-center gap-2 rounded-lg px-2.5 py-1 text-xs font-medium ring-1 ring-inset', tone)} role="status">
      <BrainCircuit className={cx('h-4 w-4', st === 'active' && 'animate-pulse-dot')} aria-hidden />
      <span>
        JARVIS · {agentStatusLabel[st]}
        {q.data && q.data.agent.phase !== 'idle' && <span className="hidden md:inline"> · {phaseLabel[q.data.agent.phase]}</span>}
      </span>
    </span>
  );
}
