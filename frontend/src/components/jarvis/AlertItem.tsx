import { Link } from 'react-router-dom';
import type { SocAlert } from '@/types';
import { SeverityBadge } from '@/components/common/Badge';
import { formatTime } from '@/utils/format';

export function AlertRow({ alert }: { alert: SocAlert }) {
  return (
    <li className="flex items-start gap-3 border-b border-panel-line/50 py-2.5 last:border-0">
      <SeverityBadge severity={alert.severity} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink">{alert.title}</p>
        <p className="line-clamp-2 text-xs text-ink-muted">{alert.summary}</p>
      </div>
      <div className="shrink-0 text-right">
        <time className="block font-mono text-xs text-ink-faint" dateTime={alert.at}>
          {formatTime(alert.at)}
        </time>
        {alert.campaignId && (
          <Link to={`/campaigns/${alert.campaignId}`} className="font-mono text-[11px] text-jarvis hover:underline">
            {alert.campaignId}
          </Link>
        )}
      </div>
    </li>
  );
}
