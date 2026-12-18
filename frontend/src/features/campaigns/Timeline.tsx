import type { TimelineEvent } from '@/types';
import { formatTime } from '@/utils/format';

const dot: Record<TimelineEvent['kind'], string> = {
  detection: 'bg-high',
  correlation: 'bg-watch',
  exposure: 'bg-high',
  protection: 'bg-jarvis',
  communication: 'bg-primary',
  verification: 'bg-ok',
  status: 'bg-ink-muted',
};

export function Timeline({ events }: { events: TimelineEvent[] }) {
  if (!events.length) return <p className="text-sm text-ink-muted">Aucun événement.</p>;
  return (
    <ol className="relative max-h-96 space-y-3 overflow-y-auto border-l border-panel-line pl-4">
      {events.map((e, i) => (
        <li key={`${e.at}-${i}`} className="relative">
          <span className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-panel ${dot[e.kind]}`} aria-hidden />
          <time className="font-mono text-[11px] text-ink-faint" dateTime={e.at}>
            {formatTime(e.at)}
          </time>
          <p className="text-sm text-ink">{e.label}</p>
        </li>
      ))}
    </ol>
  );
}
