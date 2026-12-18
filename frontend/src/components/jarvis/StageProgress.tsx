import { STAGES } from '@/mocks/stages';
import { cx } from '@/utils/format';

/** Progression des 7 étapes du scénario de démonstration. */
export function StageProgress({ stageIndex, active }: { stageIndex: number; active: boolean }) {
  return (
    <ol className="flex flex-wrap gap-1.5" aria-label="Étapes du scénario">
      {STAGES.map((s, i) => {
        const current = active && i === stageIndex;
        const done = i < stageIndex || (!active && stageIndex > 0 && i <= stageIndex);
        return (
          <li
            key={s}
            aria-current={current ? 'step' : undefined}
            className={cx(
              'flex items-center gap-1.5 rounded-md px-2 py-1 text-xs ring-1 ring-inset',
              current ? 'bg-jarvis-soft text-jarvis ring-jarvis/40' : done ? 'bg-panel-raised text-ink ring-panel-line' : 'text-ink-faint ring-panel-line',
            )}
          >
            <span className="font-mono">{i + 1}</span>
            <span className="whitespace-nowrap">{s}</span>
          </li>
        );
      })}
    </ol>
  );
}
