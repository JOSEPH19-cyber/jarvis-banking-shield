import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, FileText, ShieldCheck } from 'lucide-react';
import { api } from '@/api';
import { qk } from '@/api/queryKeys';
import { useScenarioQuery } from '@/hooks/useScenarioQuery';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/common/Card';
import { StatCard } from '@/components/common/StatCard';
import { QueryView } from '@/components/common/States';
import { MockNotice, Mono } from '@/components/common/Misc';
import { Badge, CampaignStatusBadge, ProtectionBadge, RiskBadge } from '@/components/common/Badge';
import { Timeline } from '@/features/campaigns/Timeline';
import { formatDateTime, formatMoney, formatPercent } from '@/utils/format';
import { evidenceKindLabel } from '@/utils/labels';

export default function CampaignDetailPage() {
  const { campaignId = '' } = useParams();
  const q = useScenarioQuery((s) => qk.campaign(s, campaignId), (s) => api.getCampaign(s, campaignId), { keepPrevious: false });
  const protections = useScenarioQuery(qk.protections, (s) => api.listProtections(s));
  const exposures = useScenarioQuery(qk.exposures, (s) => api.listExposures(s));

  return (
    <>
      <Link to="/campaigns" className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Campagnes
      </Link>
      <QueryView query={q}>
        {(c) => {
          const prots = (protections.data ?? []).filter((p) => p.campaignId === c.id);
          const exps = (exposures.data ?? []).filter((e) => e.campaignId === c.id);
          return (
            <>
              <PageHeader
                eyebrow={<span className="font-mono">{c.id}</span>}
                title={c.name}
                description={`Détectée le ${formatDateTime(c.detectedAt)}`}
                actions={
                  <>
                    <MockNotice compact />
                    <CampaignStatusBadge status={c.status} />
                    <Link to={`/shield?campaign=${c.id}`} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-3.5 text-sm font-medium text-on-primary hover:bg-primary-hover">
                      <ShieldCheck className="h-4 w-4" aria-hidden /> Voir la cartographie
                    </Link>
                    {c.reportId && (
                      <Link to={`/reports/${c.reportId}`} className="inline-flex h-10 items-center gap-2 rounded-lg border border-panel-line bg-panel-raised px-3.5 text-sm text-ink hover:border-ink-faint">
                        <FileText className="h-4 w-4" aria-hidden /> Rapport {c.reportId}
                      </Link>
                    )}
                  </>
                }
              />
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <StatCard label="Confiance opérationnelle" value={formatPercent(c.confidence, 0)} tone="jarvis" />
                <StatCard label="Comptes concernés" value={c.accountIds.length} tone="critical" />
                <StatCard label="Transactions associées" value={c.transactionIds.length} tone="high" />
                <StatCard label="Montants concernés" value={formatMoney(c.amount, { compact: true })} tone="high" />
                <StatCard label="Comptes exposés" value={c.exposedAccountIds.length} tone="watch" />
                <StatCard label="Mesures appliquées" value={c.protectionIds.length} tone="jarvis" />
              </div>

              <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-3">
                <Card title="Signaux communs" subtitle="Preuves observables reliant les incidents" className="xl:col-span-2">
                  {c.commonSignals.length === 0 ? (
                    <p className="text-sm text-ink-muted">Aucun signal commun identifié pour l'instant.</p>
                  ) : (
                    <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
                      {c.commonSignals.map((s) => (
                        <li key={s.id} className="rounded-lg border border-panel-line bg-night/40 p-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <Mono className="text-jarvis">{s.id}</Mono>
                            <Badge tone={s.benign ? 'ok' : 'neutral'}>{evidenceKindLabel[s.kind]}</Badge>
                            {s.benign && <Badge tone="ok">Signal bénin</Badge>}
                          </div>
                          <p className="mt-1.5 font-mono text-sm text-ink">{s.label}</p>
                          <p className="text-xs text-ink-muted">{s.description}</p>
                          <p className="mt-1 text-[11px] text-ink-faint">
                            {s.accountIds.length} comptes · observé {formatDateTime(s.observedAt)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
                <Card title="Chronologie">
                  <Timeline events={c.timeline} />
                </Card>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
                <Card title="Comptes concernés" subtitle="Comptes associés à un incident">
                  <ul className="flex flex-wrap gap-1.5">
                    {c.accountIds.map((a) => (
                      <li key={a}>
                        <Link to={`/accounts?account=${a}`} className="inline-block rounded-md bg-critical-soft px-2 py-1 font-mono text-xs text-critical-ink ring-1 ring-inset ring-critical/30 hover:ring-critical">
                          {a}
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <h3 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wider text-ink-muted">Transactions associées</h3>
                  <ul className="flex flex-wrap gap-1.5">
                    {c.transactionIds.map((t) => (
                      <li key={t}>
                        <Link to={`/transactions?tx=${t}`} className="inline-block rounded-md bg-panel-raised px-2 py-1 font-mono text-xs text-ink hover:text-jarvis">
                          {t}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Card>
                <Card title="Comptes potentiellement exposés" subtitle="Exposition préventive ≠ compte compromis">
                  {exps.length === 0 ? (
                    <p className="text-sm text-ink-muted">Aucun compte exposé identifié.</p>
                  ) : (
                    <ul className="max-h-80 divide-y divide-panel-line/50 overflow-y-auto">
                      {exps.map((e) => {
                        const p = prots.find((x) => x.accountId === e.accountId && x.status === 'active');
                        return (
                          <li key={e.accountId} className="flex flex-wrap items-center gap-2 py-2">
                            <Link to={`/accounts?account=${e.accountId}`} className="font-mono text-sm text-ink hover:text-jarvis">
                              {e.accountId}
                            </Link>
                            <RiskBadge level={e.riskLevel} />
                            <span className="font-mono text-xs text-ink-muted">indice {e.exposureIndex}</span>
                            <span className="ml-auto">
                              <ProtectionBadge kind={p?.kind} />
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </Card>
              </div>
            </>
          );
        }}
      </QueryView>
    </>
  );
}
