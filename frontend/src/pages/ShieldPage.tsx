import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { api } from '@/api';
import { qk } from '@/api/queryKeys';
import { useScenarioQuery } from '@/hooks/useScenarioQuery';
import { useSimulation } from '@/features/simulation/SimulationProvider';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/common/Card';
import { StatCard } from '@/components/common/StatCard';
import { EmptyState, LoadingState, QueryView } from '@/components/common/States';
import { MockNotice } from '@/components/common/Misc';
import { Field, SelectInput } from '@/components/common/Fields';
import { CampaignStatusBadge, RiskBadge } from '@/components/common/Badge';
import { SimulationControls } from '@/components/jarvis/SimulationControls';
import { StageProgress } from '@/components/jarvis/StageProgress';
import { ThreatGraph } from '@/components/graph/ThreatGraph';
import { GraphLegend } from '@/features/shield/GraphLegend';
import { NodeDetailPanel } from '@/features/shield/NodeDetailPanel';
import { ALL_RELATIONS, useGraphFilters } from '@/features/shield/useGraphFilters';
import type { GraphNode } from '@/types';
import { cx, formatPercent } from '@/utils/format';
import { relationLabel, riskColor } from '@/utils/labels';

export default function ShieldPage() {
  const { sim } = useSimulation();
  const [params, setParams] = useSearchParams();
  const campaigns = useScenarioQuery(qk.campaigns, (s) => api.listCampaigns(s));
  const dash = useScenarioQuery(qk.dashboard, (s) => api.getDashboard(s));
  const requested = params.get('campaign');
  const campaignId = requested ?? campaigns.data?.find((c) => c.status !== 'closed')?.id ?? campaigns.data?.[0]?.id ?? null;
  const campaign = campaigns.data?.find((c) => c.id === campaignId);
  const graph = useScenarioQuery((s) => qk.graph(s, campaignId ?? ''), (s) => api.getGraph(s, campaignId!), { enabled: !!campaignId, keepPrevious: false });
  const filters = useGraphFilters();
  const [selected, setSelected] = useState<GraphNode | null>(null);

  useEffect(() => setSelected(null), [campaignId]);

  const stats = useMemo(() => {
    const g = graph.data;
    if (!g) return null;
    const partOf = new Set(g.relations.filter((r) => r.kind === 'part_of').map((r) => r.source));
    const accounts = g.nodes.filter((n) => n.kind === 'account');
    // Statut explicite du backend si disponible, sinon convention du simulateur local (relation « part_of »).
    const isIncident = (a: (typeof accounts)[number]) => (a.exposureStatus != null ? a.exposureStatus === 'incident' : partOf.has(a.id));
    const isExposed = (a: (typeof accounts)[number]) => (a.exposureStatus != null ? a.exposureStatus === 'exposed' : !partOf.has(a.id));
    return {
      incidents: accounts.filter(isIncident),
      exposed: accounts.filter(isExposed),
      protectedCount: accounts.filter((a) => a.protected).length,
    };
  }, [graph.data]);

  const selectCampaign = (id: string) => {
    const next = new URLSearchParams(params);
    next.set('campaign', id);
    setParams(next, { replace: true });
  };

  return (
    <>
      <PageHeader
        eyebrow="Fonctionnalité signature"
        title="JARVIS Predictive Shield"
        description="Une menace détectée sur certains comptes permet d'identifier et de protéger préventivement les comptes exposés."
        actions={
          <>
            <MockNotice compact />
            <SimulationControls size="md" />
          </>
        }
      />

      {sim?.scenarioId && sim.status !== 'idle' && (
        <div className="mb-4">
          <StageProgress stageIndex={sim.stageIndex} active={sim.status === 'running' || sim.status === 'paused'} />
        </div>
      )}

      <div className={`mb-5 grid grid-cols-2 gap-3 ${api.origin === 'api' ? 'lg:grid-cols-3' : 'lg:grid-cols-4'}`}>
        <StatCard label="Comptes avec incident" value={stats?.incidents.length ?? '—'} tone="critical" />
        <StatCard label="Comptes exposés" value={(api.origin === 'api' ? campaign?.exposedAccountIds.length : undefined) ?? stats?.exposed.length ?? '—'} tone="high" hint="Exposition préventive ≠ compromission" />
        <StatCard
          label="Protections actives (graphe)"
          value={stats?.protectedCount ?? '—'}
          tone="jarvis"
          icon={<ShieldCheck className="h-4 w-4" />}
          hint={api.origin === 'api' && campaign ? `${campaign.protectionIds.length} appliquée${campaign.protectionIds.length > 1 ? 's' : ''} pendant le rejeu` : undefined}
        />
        {api.origin !== 'api' && <StatCard label="Opérations légitimes réussies" value={formatPercent(dash.data?.legitSuccessRate)} tone="ok" />}
      </div>

      {campaigns.isPending && campaigns.fetchStatus !== 'idle' ? (
        <Card>
          <LoadingState rows={6} />
        </Card>
      ) : !campaignId ? (
        <Card>
          <EmptyState
            icon={<ShieldCheck className="h-5 w-5" />}
            title="Bouclier en veille"
            description="Aucune campagne suspectée pour l'instant. Le sous-graphe pertinent apparaîtra dès que JARVIS corrélera plusieurs incidents. Démarrez la simulation depuis l'en-tête ou le centre de démonstration."
            action={<SimulationControls size="md" />}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <Card
            className="xl:col-span-2"
            title={
              <span className="flex flex-wrap items-center gap-2">
                Cartographie dynamique {campaign && <CampaignStatusBadge status={campaign.status} />}
              </span>
            }
            subtitle="Sous-graphe de la campagne sélectionnée — molette pour zoomer, glisser pour déplacer"
            actions={
              <div className="w-52">
                <Field label="Campagne" htmlFor="shield-campaign">
                  <SelectInput id="shield-campaign" value={campaignId} onChange={(e) => selectCampaign(e.target.value)} className="h-8 text-xs">
                    {(campaigns.data ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.id} — {c.name}
                      </option>
                    ))}
                  </SelectInput>
                </Field>
              </div>
            }
          >
            <fieldset className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <legend className="sr-only">Filtrer les relations du graphe</legend>
              {ALL_RELATIONS.map((k) => (
                <label key={k} className="flex cursor-pointer items-center gap-1.5 text-xs text-ink-muted">
                  <input type="checkbox" className="accent-jarvis" checked={filters.relations.has(k)} onChange={() => filters.toggleRelation(k)} />
                  {relationLabel[k]}
                </label>
              ))}
              <span className="hidden h-4 w-px bg-panel-line sm:block" aria-hidden />
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-ink-muted">
                <input type="checkbox" className="accent-jarvis" checked={filters.showTransactions} onChange={(e) => filters.setShowTransactions(e.target.checked)} />
                Transactions
              </label>
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-ink-muted">
                <input type="checkbox" className="accent-jarvis" checked={filters.showProtections} onChange={(e) => filters.setShowProtections(e.target.checked)} />
                Afficher les protections
              </label>
            </fieldset>
            <QueryView query={graph} loading={<LoadingState rows={8} />}>
              {(g) => (
                <>
                  <ThreatGraph
                    data={g}
                    visibleRelations={filters.relations}
                    showTransactions={filters.showTransactions}
                    showProtections={filters.showProtections}
                    selectedId={selected?.id ?? null}
                    onSelect={setSelected}
                    height="min(62vh, 600px)"
                  />
                  <div className="mt-3">
                    <GraphLegend />
                  </div>
                </>
              )}
            </QueryView>
          </Card>

          <div className="space-y-5">
            <Card title="Détail du nœud" subtitle="Preuves et état de protection">
              {graph.data ? <NodeDetailPanel node={selected} graph={graph.data} campaign={campaign} /> : <LoadingState rows={3} />}
            </Card>
            <Card title="Comptes du sous-graphe" subtitle="Alternative accessible au graphe">
              <QueryView query={graph} isEmpty={(g) => !g.nodes.some((n) => n.kind === 'account')} empty={<EmptyState title="Aucun compte dans le graphe" />}>
                {(g) => (
                  <ul className="max-h-80 space-y-1 overflow-y-auto pr-1">
                    {g.nodes
                      .filter((n) => n.kind === 'account')
                      .sort((a, b) => Number(b.protected) - Number(a.protected))
                      .map((n) => (
                        <li key={n.id}>
                          <button
                            type="button"
                            onClick={() => setSelected(n)}
                            aria-pressed={selected?.id === n.id}
                            className={cx(
                              'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-panel-raised',
                              selected?.id === n.id && 'bg-panel-raised ring-1 ring-inset ring-panel-line',
                            )}
                          >
                            <span className={cx('h-2.5 w-2.5 shrink-0 rounded-full', n.protected ? 'ring-2 ring-jarvis ring-offset-1 ring-offset-panel' : '')} style={{ background: n.riskLevel ? undefined : 'rgb(var(--c-ink-faint))' }} aria-hidden>
                              <span className="block h-full w-full rounded-full" style={{ background: riskColor[n.riskLevel ?? 'low'] }} />
                            </span>
                            <span className="font-mono text-sm text-ink">{n.label}</span>
                            <span className="ml-auto flex items-center gap-1.5">
                              <RiskBadge level={n.riskLevel} />
                              {n.protected && <span className="text-[11px] text-jarvis">protégé</span>}
                            </span>
                          </button>
                        </li>
                      ))}
                  </ul>
                )}
              </QueryView>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
