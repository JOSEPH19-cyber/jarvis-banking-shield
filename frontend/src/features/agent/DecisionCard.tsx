import { Check, Scale, X } from 'lucide-react';
import type { Decision } from '@/types';
import { DecisionStatusBadge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Mono } from '@/components/common/Misc';
import { formatTime } from '@/utils/format';

interface Props {
  decision: Decision;
  canApprove: boolean;
  onResolve?: (approve: boolean) => void;
  pending?: boolean;
}

export function DecisionCard({ decision: d, canApprove, onResolve, pending }: Props) {
  return (
    <li className="rounded-lg border border-panel-line bg-night/40 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink">{d.summary}</p>
          <p className="mt-0.5 text-xs text-ink-muted">
            <Mono className="text-ink-muted">{d.id}</Mono> · {formatTime(d.at)} · cible <Mono className="text-ink-muted">{d.target}</Mono>
          </p>
        </div>
        <DecisionStatusBadge status={d.status} />
      </div>
      <p className="mt-2 text-xs text-ink">
        <span className="text-ink-muted">Justification : </span>
        {d.justification}
      </p>
      <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
        <Scale className="h-3.5 w-3.5" aria-hidden /> {d.policyRule}
        {d.decidedBy && <span>· {d.decidedBy === 'human' ? 'décision humaine' : 'moteur de politiques'}</span>}
      </p>
      {d.evidenceIds.length > 0 && (
        <p className="mt-1 text-xs text-ink-muted">
          Preuves : {d.evidenceIds.map((e) => <Mono key={e} className="mr-1.5 text-ink-muted">{e}</Mono>)}
        </p>
      )}
      {d.status === 'pending_human' && onResolve && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button size="sm" variant="success" icon={<Check className="h-3.5 w-3.5" />} disabled={!canApprove} loading={pending} onClick={() => onResolve(true)}>
            Valider
          </Button>
          <Button size="sm" variant="danger" icon={<X className="h-3.5 w-3.5" />} disabled={!canApprove} onClick={() => onResolve(false)}>
            Refuser
          </Button>
          {!canApprove && <span className="text-xs text-ink-muted">Validation réservée au responsable de sécurité.</span>}
        </div>
      )}
    </li>
  );
}
