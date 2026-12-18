import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { api, DATA_MODE } from '@/api';
import { qk } from '@/api/queryKeys';
import { useScenarioQuery } from '@/hooks/useScenarioQuery';
import { Button } from '@/components/common/Button';
import { QueryView } from '@/components/common/States';
import { Mono } from '@/components/common/Misc';
import { CampaignStatusBadge, DecisionStatusBadge } from '@/components/common/Badge';
import { Timeline } from '@/features/campaigns/Timeline';
import { formatDateTime, formatMoney } from '@/utils/format';
import { campaignStatusLabel, evidenceKindLabel } from '@/utils/labels';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="print-break border-t border-panel-line pt-4">
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-ink-muted">{title}</h2>
      {children}
    </section>
  );
}

export default function ReportDetailPage() {
  const { reportId = '' } = useParams();
  const q = useScenarioQuery((s) => qk.report(s, reportId), (s) => api.getReport(s, reportId), { keepPrevious: false });
  return (
    <>
      <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
        <Link to="/reports" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Rapports
        </Link>
        <Button variant="primary" icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
          Imprimer / Enregistrer en PDF
        </Button>
      </div>
      <QueryView query={q}>
        {(r) => {
          const authorized = r.decisions.filter((d) => d.status === 'executed' || d.status === 'authorized');
          const refused = r.decisions.filter((d) => d.status === 'refused');
          const pending = r.decisions.filter((d) => d.status === 'pending_human');
          return (
            <article className="print-area mx-auto max-w-4xl space-y-5 rounded-xl border border-panel-line bg-panel p-5 shadow-panel sm:p-8">
              <header>
                <p className="text-xs uppercase tracking-[0.2em] text-jarvis">JARVIS Banking Shield · Rapport d'incident</p>
                <h1 className="mt-2 text-2xl font-semibold text-ink">{r.title}</h1>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-ink-muted">
                  <span>
                    Rapport <Mono>{r.id}</Mono>
                  </span>
                  <span>Généré le {formatDateTime(r.generatedAt)}</span>
                  <span>
                    Campagne <Mono>{r.campaignId}</Mono>
                  </span>
                  <span className="no-print">
                    <CampaignStatusBadge status={r.incidentStatus} />
                  </span>
                  <span className="hidden print:inline">Statut : {campaignStatusLabel[r.incidentStatus]}</span>
                </div>
                {DATA_MODE === 'mock' && (
                  <p className="mt-3 rounded-md border border-watch/30 bg-watch-soft px-3 py-1.5 text-xs text-watch">
                    Document de démonstration généré à partir de données simulées — sans valeur opérationnelle.
                  </p>
                )}
              </header>

              <Section title="Résumé exécutif">
                <p className="text-sm leading-relaxed text-ink">{r.executiveSummary}</p>
              </Section>
              <Section title="Description de la campagne">
                <p className="text-sm leading-relaxed text-ink">{r.description}</p>
              </Section>
              <Section title="Montants concernés">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-lg border border-panel-line p-3">
                    <p className="text-xs text-ink-muted">Montant concerné (simulé)</p>
                    <p className="font-mono text-lg text-ink">{formatMoney(r.amounts.atRisk)}</p>
                  </div>
                  <div className="rounded-lg border border-panel-line p-3">
                    <p className="text-xs text-ink-muted">Montant évité (simulé)</p>
                    <p className="font-mono text-lg text-ok">{formatMoney(r.amounts.prevented)}</p>
                  </div>
                </div>
              </Section>
              <Section title="Chronologie des événements">
                <Timeline events={r.timeline} />
              </Section>
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <Section title={`Comptes concernés (${r.affectedAccountIds.length})`}>
                  <p className="font-mono text-xs leading-relaxed text-ink">{r.affectedAccountIds.join(', ') || '—'}</p>
                </Section>
                <Section title={`Comptes potentiellement exposés (${r.exposedAccountIds.length})`}>
                  <p className="font-mono text-xs leading-relaxed text-ink">{r.exposedAccountIds.join(', ') || '—'}</p>
                  <p className="mt-1 text-xs text-ink-muted">Exposition préventive : ne signifie pas une compromission.</p>
                </Section>
              </div>
              <Section title="Preuves disponibles">
                <ul className="space-y-1.5 text-sm">
                  {r.evidence.map((e) => (
                    <li key={e.id}>
                      <Mono>{e.id}</Mono> · {evidenceKindLabel[e.kind]} · <Mono>{e.label}</Mono> — <span className="text-ink-muted">{e.description}</span>
                    </li>
                  ))}
                </ul>
              </Section>
              <Section title="Décisions de JARVIS">
                <ul className="space-y-1.5 text-sm">
                  {r.decisions.map((d) => (
                    <li key={d.id} className="flex flex-wrap items-center gap-2">
                      <Mono className="text-ink-muted">{d.id}</Mono>
                      <span className="text-ink">{d.summary}</span>
                      <DecisionStatusBadge status={d.status} />
                      <span className="text-xs text-ink-faint">{d.policyRule}</span>
                    </li>
                  ))}
                </ul>
              </Section>
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <Section title={`Actions autorisées (${authorized.length})`}>
                  <ul className="list-inside list-disc text-sm text-ink">{authorized.map((d) => <li key={d.id}>{d.summary}</li>)}</ul>
                  {pending.length > 0 && <p className="mt-2 text-xs text-watch">{pending.length} décision(s) en attente de validation humaine.</p>}
                </Section>
                <Section title={`Actions refusées (${refused.length})`}>
                  <ul className="space-y-1 text-sm text-ink">
                    {refused.map((d) => (
                      <li key={d.id}>
                        {d.summary} <span className="text-xs text-ink-muted">— {d.policyRule}</span>
                      </li>
                    ))}
                  </ul>
                </Section>
              </div>
              <Section title="Résultats observés">
                <ul className="list-inside list-disc text-sm text-ink">{r.outcomes.map((o) => <li key={o.id}>{o.description}</li>)}</ul>
              </Section>
              <Section title="Recommandations">
                <ol className="list-inside list-decimal space-y-1 text-sm text-ink">{r.recommendations.map((x) => <li key={x}>{x}</li>)}</ol>
              </Section>
              <Section title="Statut de l'incident">
                <p className="text-sm text-ink">{campaignStatusLabel[r.incidentStatus]}</p>
              </Section>
            </article>
          );
        }}
      </QueryView>
    </>
  );
}
