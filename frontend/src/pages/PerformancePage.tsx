import { Hourglass, TrendingDown, TrendingUp } from 'lucide-react';
import { Line, LineChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Link } from 'react-router-dom';
import { api, DATA_MODE } from '@/api';
import { qk } from '@/api/queryKeys';
import { useScenarioQuery } from '@/hooks/useScenarioQuery';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/common/Card';
import { EmptyState, QueryView } from '@/components/common/States';
import { MockNotice } from '@/components/common/Misc';
import { CompareBars } from '@/components/charts/CompareBars';
import { axisProps, ChartTooltip, chartColors } from '@/components/charts/theme';
import type { EnvironmentMetrics } from '@/types';
import { formatDuration, formatMoney, formatNumber, formatPercent } from '@/utils/format';
import { scenarioLabel } from '@/utils/labels';

interface Row {
  label: string;
  get: (m: EnvironmentMetrics) => number;
  fmt: (v: number, m: EnvironmentMetrics) => string;
  better: 'lower' | 'higher';
}

const rows: Row[] = [
  { label: 'Temps de détection', get: (m) => m.detectionTimeSec, fmt: (v) => formatDuration(v), better: 'lower' },
  { label: 'Temps de réaction', get: (m) => m.reactionTimeSec, fmt: (v) => formatDuration(v), better: 'lower' },
  { label: 'Précision', get: (m) => m.precision, fmt: (v) => formatPercent(v), better: 'higher' },
  { label: 'Rappel', get: (m) => m.recall, fmt: (v) => formatPercent(v), better: 'higher' },
  { label: 'Taux de faux positifs', get: (m) => m.falsePositiveRate, fmt: (v) => formatPercent(v, 2), better: 'lower' },
  { label: 'Montants frauduleux évités', get: (m) => m.prevented.amountMinor, fmt: (_v, m) => formatMoney(m.prevented), better: 'higher' },
  { label: 'Comptes protégés avant leur premier incident', get: (m) => m.protectedBeforeIncident, fmt: (v) => formatNumber(v), better: 'higher' },
  { label: 'Clients légitimes pénalisés', get: (m) => m.legitPenalized, fmt: (v) => formatNumber(v), better: 'lower' },
  { label: 'Taux de réussite des transactions légitimes', get: (m) => m.legitSuccessRate, fmt: (v) => formatPercent(v, 2), better: 'higher' },
  { label: 'Latence introduite', get: (m) => m.latencyMs, fmt: (v) => `${formatNumber(v)} ms`, better: 'lower' },
];

export default function PerformancePage() {
  const q = useScenarioQuery(qk.metrics, (s) => api.getMetrics(s));
  return (
    <>
      <PageHeader
        eyebrow="Évaluation"
        title="Performances et évaluation"
        description="Comparaison entre une défense réactive (A) et la défense proactive et adaptative de JARVIS (B), sur le même scénario et le même détecteur de référence."
      />
      <MockNotice className="mb-5" />
      <QueryView
        query={q}
        isEmpty={(m) => !m.available || !m.reactive || !m.proactive}
        empty={
          <Card>
            {DATA_MODE === 'api' ? (
              <EmptyState
                icon={<Hourglass className="h-5 w-5" />}
                title="Évaluation A/B/C hors API"
                description="Le backend calcule la comparaison réactif / bouclier / JARVIS hors ligne, avec les étiquettes réservées à l'évaluateur : python -m jarvis.evaluate_agent (voir backend/TESTING.md). Aucun indicateur n'est exposé par l'API, donc aucun n'est affiché ici."
              />
            ) : (
            <EmptyState
              icon={<Hourglass className="h-5 w-5" />}
              title="Résultats d'évaluation en attente"
              description="Les indicateurs sont publiés à la fin d'un scénario complet. Aucune valeur n'est affichée tant qu'elle n'a pas été produite."
              action={
                <Link to="/demo" className="text-sm text-jarvis hover:underline">
                  Lancer un scénario depuis le centre de démonstration
                </Link>
              }
            />
            )}
          </Card>
        }
      >
        {(m) => {
          const A = m.reactive!;
          const B = m.proactive!;
          return (
            <>
              <p className="mb-4 text-sm text-ink-muted">
                Scénario évalué : <span className="text-ink">{m.scenario ? scenarioLabel[m.scenario] : '—'}</span>
              </p>
              <Card title="Indicateurs comparés">
                <div className="-mx-4 overflow-x-auto">
                  <table className="w-full min-w-[560px] text-sm">
                    <caption className="sr-only">Comparaison des indicateurs entre défense réactive et JARVIS</caption>
                    <thead>
                      <tr className="border-b border-panel-line text-left text-[11px] uppercase tracking-wide text-ink-muted">
                        <th scope="col" className="px-4 py-2 font-medium">Indicateur</th>
                        <th scope="col" className="px-4 py-2 text-right font-medium">A · Réactive</th>
                        <th scope="col" className="px-4 py-2 text-right font-medium">B · JARVIS</th>
                        <th scope="col" className="px-4 py-2 text-right font-medium">Tendance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => {
                        const a = r.get(A);
                        const b = r.get(B);
                        const better = a === b ? null : r.better === 'lower' ? b < a : b > a;
                        return (
                          <tr key={r.label} className="border-b border-panel-line/50">
                            <th scope="row" className="px-4 py-2.5 text-left font-normal text-ink">{r.label}</th>
                            <td className="px-4 py-2.5 text-right font-mono text-ink-muted">{r.fmt(a, A)}</td>
                            <td className="px-4 py-2.5 text-right font-mono text-jarvis">{r.fmt(b, B)}</td>
                            <td className="px-4 py-2.5 text-right">
                              {better === null ? (
                                <span className="text-xs text-ink-faint">identique</span>
                              ) : better ? (
                                <span className="inline-flex items-center gap-1 text-xs text-ok"><TrendingUp className="h-3.5 w-3.5" aria-hidden />Amélioration</span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-xs text-high"><TrendingDown className="h-3.5 w-3.5" aria-hidden />Coût</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>

              <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
                <Card title="Temps de réaction (s)" subtitle="Plus bas = meilleur">
                  <CompareBars ariaLabel="Comparaison des temps de détection et de réaction" data={[{ name: 'Détection', reactive: A.detectionTimeSec, proactive: B.detectionTimeSec }, { name: 'Réaction', reactive: A.reactionTimeSec, proactive: B.reactionTimeSec }]} />
                </Card>
                <Card title="Qualité et continuité (%)" subtitle="Précision, rappel, réussite des transactions légitimes">
                  <CompareBars
                    ariaLabel="Comparaison précision, rappel et taux de réussite"
                    formatter={(v) => `${Math.round(v)} %`}
                    data={[
                      { name: 'Précision', reactive: A.precision * 100, proactive: B.precision * 100 },
                      { name: 'Rappel', reactive: A.recall * 100, proactive: B.recall * 100 },
                      { name: 'Légitimes OK', reactive: A.legitSuccessRate * 100, proactive: B.legitSuccessRate * 100 },
                    ]}
                  />
                </Card>
                <Card title="Clients et comptes" subtitle="Comptes protégés en amont vs clients légitimes pénalisés">
                  <CompareBars
                    ariaLabel="Comptes protégés avant incident et clients pénalisés"
                    data={[
                      { name: 'Protégés avant incident', reactive: A.protectedBeforeIncident, proactive: B.protectedBeforeIncident },
                      { name: 'Légitimes pénalisés', reactive: A.legitPenalized, proactive: B.legitPenalized },
                    ]}
                  />
                </Card>
                <Card title="Pertes frauduleuses cumulées (USD, simulées)" subtitle="Montant tenté sans défense proactive vs pertes avec JARVIS">
                  {m.lossSeries.length === 0 ? (
                    <EmptyState title="Aucune série disponible" />
                  ) : (
                    <div style={{ height: 240 }} role="img" aria-label="Évolution des pertes cumulées">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={m.lossSeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                          <CartesianGrid stroke={chartColors.grid} strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="t" {...axisProps} tickFormatter={(v) => `${v}s`} minTickGap={30} />
                          <YAxis {...axisProps} width={56} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                          <Tooltip content={<ChartTooltip formatter={(v) => `${formatNumber(Math.round(v))} USD`} />} labelFormatter={(v) => `t+${v}s`} />
                          <Legend wrapperStyle={{ fontSize: 12, color: chartColors.muted }} iconType="circle" iconSize={8} />
                          <Line type="stepAfter" dataKey="reactive" name="A · Défense réactive" stroke={chartColors.muted} strokeWidth={2} dot={false} isAnimationActive={false} />
                          <Line type="stepAfter" dataKey="proactive" name="B · JARVIS" stroke={chartColors.jarvis} strokeWidth={2} dot={false} isAnimationActive={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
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
