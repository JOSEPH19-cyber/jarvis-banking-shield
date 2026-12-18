import { AnimatePresence, motion } from 'framer-motion';
import type { AgentActivity, AgentActivityKind } from '@/types';
import { formatTime, cx } from '@/utils/format';
import { phaseLabel } from '@/utils/labels';
import { readColor, useTheme } from '@/features/theme/ThemeProvider';

const kindStyle: Record<AgentActivityKind, string> = {
  detection: 'text-high',
  tool: 'text-ink-muted',
  correlation: 'text-watch',
  decision: 'text-primary-ink',
  policy: 'text-primary-ink',
  action: 'text-jarvis',
  alert: 'text-critical-ink',
  verification: 'text-ok',
  system: 'text-ink-muted',
};

export const activityKindLabel: Record<AgentActivityKind, string> = {
  detection: 'Détection',
  tool: 'Outil',
  correlation: 'Corrélation',
  decision: 'Décision',
  policy: 'Politique',
  action: 'Action',
  alert: 'Communication',
  verification: 'Vérification',
  system: 'Système',
};

/** Journal d'activité de l'agent — justifications opérationnelles horodatées. */
export function ActivityLog({ items, maxHeight = 420, compact }: { items: AgentActivity[]; maxHeight?: number; compact?: boolean }) {
  useTheme(); // re-rendu au changement de thème
  const flash = readColor('jarvis', 0.12);
  const flashEnd = readColor('jarvis', 0);
  return (
    <ol className="overflow-y-auto pr-1 font-mono text-xs" style={{ maxHeight }} aria-live="polite" aria-relevant="additions" aria-label="Journal d'activité de JARVIS">
      <AnimatePresence initial={false}>
        {items.map((a) => (
          <motion.li
            key={a.id}
            layout="position"
            initial={{ opacity: 0, y: -6, backgroundColor: flash }}
            animate={{ opacity: 1, y: 0, backgroundColor: flashEnd }}
            transition={{ duration: 0.6 }}
            className="flex gap-3 border-b border-panel-line/40 px-1 py-1.5 last:border-0"
          >
            <time className="shrink-0 tabular-nums text-ink-faint" dateTime={a.at}>
              {formatTime(a.at)}
            </time>
            {!compact && (
              <span className={cx('hidden w-24 shrink-0 sm:inline', kindStyle[a.kind])}>{activityKindLabel[a.kind]}</span>
            )}
            <span className="min-w-0 break-words font-sans text-[13px] leading-snug text-ink">
              {a.message}
              {!compact && <span className="ml-2 font-mono text-[10px] uppercase text-ink-faint">{phaseLabel[a.phase]}</span>}
            </span>
          </motion.li>
        ))}
      </AnimatePresence>
    </ol>
  );
}
