import { motion } from 'framer-motion';
import { CheckCircle2, Eye, Lightbulb, Radar, Zap, ShieldCheck } from 'lucide-react';
import type { AgentPhase } from '@/types';
import { agentPhases, phaseLabel } from '@/utils/labels';
import { cx } from '@/utils/format';

const icons = { observe: Eye, understand: Lightbulb, anticipate: Radar, act: Zap, verify: ShieldCheck } as const;
const hints: Record<Exclude<AgentPhase, 'idle'>, string> = {
  observe: 'Flux, anomalies',
  understand: 'Corrélation, campagne',
  anticipate: 'Comptes exposés',
  act: 'Politiques, protections',
  verify: 'Efficacité, continuité',
};

/** Cycle Observer → Comprendre → Anticiper → Agir → Vérifier, avec mise en évidence de la phase courante. */
export function AgentCycle({ phase }: { phase: AgentPhase }) {
  const current = agentPhases.indexOf(phase);
  return (
    <ol className="grid grid-cols-1 gap-2 sm:grid-cols-5" aria-label="Cycle de fonctionnement de JARVIS">
      {agentPhases.map((p, i) => {
        const Icon = icons[p as keyof typeof icons];
        const active = i === current;
        const done = current > i;
        return (
          <li
            key={p}
            aria-current={active ? 'step' : undefined}
            className={cx(
              'relative flex items-center gap-3 overflow-hidden rounded-lg border px-3 py-3 sm:flex-col sm:items-start sm:gap-2',
              active ? 'border-jarvis/60 bg-jarvis-soft' : done ? 'border-panel-line bg-panel-raised/60' : 'border-panel-line bg-panel',
            )}
          >
            {active && (
              <motion.span
                className="absolute inset-x-0 bottom-0 h-0.5 bg-jarvis"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 1.2, repeat: Infinity, repeatType: 'reverse' }}
                style={{ originX: 0 }}
                aria-hidden
              />
            )}
            <span className={cx('grid h-8 w-8 shrink-0 place-items-center rounded-md', active ? 'bg-jarvis text-night' : done ? 'bg-ok-soft text-ok' : 'bg-panel-raised text-ink-faint')}>
              {done ? <CheckCircle2 className="h-4 w-4" aria-hidden /> : <Icon className="h-4 w-4" aria-hidden />}
            </span>
            <div className="min-w-0">
              <p className={cx('truncate text-xs font-semibold uppercase tracking-wide xl:text-sm', active ? 'text-jarvis' : done ? 'text-ink' : 'text-ink-muted')}>
                {i + 1}. {phaseLabel[p]}
              </p>
              <p className="truncate text-xs text-ink-muted">{hints[p as Exclude<AgentPhase, 'idle'>]}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
