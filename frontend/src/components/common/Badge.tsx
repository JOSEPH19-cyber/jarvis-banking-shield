import type { ReactNode } from 'react';
import type { CampaignStatus, DecisionStatus, ProtectionKind, RiskLevel, Severity, TransactionStatus } from '@/types';
import { cx } from '@/utils/format';
import {
  campaignStatusLabel,
  decisionStatusLabel,
  protectionShort,
  riskLabel,
  severityLabel,
  txStatusLabel,
} from '@/utils/labels';

export type Tone = 'neutral' | 'ok' | 'watch' | 'high' | 'critical' | 'jarvis' | 'primary';

const tones: Record<Tone, string> = {
  neutral: 'bg-panel-raised text-ink-muted ring-panel-line',
  ok: 'bg-ok-soft text-ok ring-ok/30',
  watch: 'bg-watch-soft text-watch ring-watch/30',
  high: 'bg-high-soft text-high ring-high/30',
  critical: 'bg-critical-soft text-critical-ink ring-critical/40',
  jarvis: 'bg-jarvis-soft text-jarvis ring-jarvis/30',
  primary: 'bg-primary-soft text-primary-ink ring-primary/40',
};

export function Badge({ tone = 'neutral', children, dot, className }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cx('inline-flex max-w-full items-center gap-1.5 truncate rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset', tones[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

export const riskTone: Record<RiskLevel, Tone> = { low: 'ok', moderate: 'watch', high: 'high', critical: 'critical' };

export function RiskBadge({ level }: { level: RiskLevel | null | undefined }) {
  if (!level) return <span className="text-ink-faint">—</span>;
  return (
    <Badge tone={riskTone[level]} dot>
      {riskLabel[level]}
    </Badge>
  );
}

const severityTone: Record<Severity, Tone> = { info: 'neutral', low: 'ok', medium: 'watch', high: 'high', critical: 'critical' };
export function SeverityBadge({ severity }: { severity: Severity }) {
  return <Badge tone={severityTone[severity]} dot>{severityLabel[severity]}</Badge>;
}

const protTone: Record<ProtectionKind, Tone> = { normal: 'neutral', enhanced_monitoring: 'watch', step_up_auth: 'jarvis', transaction_hold: 'jarvis' };
export function ProtectionBadge({ kind }: { kind: ProtectionKind | null | undefined }) {
  if (!kind || kind === 'normal') return <span className="text-ink-faint">—</span>;
  return <Badge tone={protTone[kind]}>{protectionShort[kind]}</Badge>;
}

const txTone: Record<TransactionStatus, Tone> = {
  approved: 'neutral',
  under_review: 'watch',
  step_up_required: 'jarvis',
  step_up_passed: 'ok',
  step_up_failed: 'jarvis',
  held: 'jarvis',
  released: 'ok',
};
export function TxStatusBadge({ status }: { status: TransactionStatus }) {
  return <Badge tone={txTone[status]}>{txStatusLabel[status]}</Badge>;
}

const campTone: Record<CampaignStatus, Tone> = { candidate: 'watch', analyzing: 'high', containment: 'jarvis', monitoring: 'primary', closed: 'neutral' };
export function CampaignStatusBadge({ status }: { status: CampaignStatus }) {
  return <Badge tone={campTone[status]} dot>{campaignStatusLabel[status]}</Badge>;
}

const decTone: Record<DecisionStatus, Tone> = { proposed: 'neutral', authorized: 'primary', refused: 'critical', pending_human: 'watch', executed: 'jarvis' };
export function DecisionStatusBadge({ status }: { status: DecisionStatus }) {
  return <Badge tone={decTone[status]}>{decisionStatusLabel[status]}</Badge>;
}
