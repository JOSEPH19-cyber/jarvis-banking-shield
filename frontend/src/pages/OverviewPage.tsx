import { Link } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  ArrowRight,
  Ban,
  CheckCircle2,
  CircleDollarSign,
  Network,
  Radar,
  ShieldCheck,
  Users,
  ArrowLeftRight,
  Server,
} from 'lucide-react';
import { api, DATA_MODE } from '@/api';
import { qk } from '@/api/queryKeys';
import { useQuery } from '@tanstack/react-query';
import { useScenarioQuery } from '@/hooks/useScenarioQuery';
import { useSimulation } from '@/features/simulation/SimulationProvider';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/common/Card';
import { StatCard } from '@/components/common/StatCard';
import { EmptyState, ErrorState, LoadingState, QueryView } from '@/components/common/States';
import { MockNotice } from '@/components/common/Misc';
import { Badge } from '@/components/common/Badge';
import { TimeSeriesChart } from '@/components/charts/TimeSeriesChart';
import { RiskDonut } from '@/components/charts/RiskDonut';
import { chartColors } from '@/components/charts/theme';
import { ActivityLog } from '@/components/jarvis/ActivityLog';
import { AlertRow } from '@/components/jarvis/AlertItem';
import { SimulationControls } from '@/components/jarvis/SimulationControls';
import { StageProgress } from '@/components/jarvis/StageProgress';
import { ThreatGraph } from '@/components/graph/ThreatGraph';
import { ALL_RELATIONS } from '@/features/shield/useGraphFilters';
import { GraphLegend } from '@/features/shield/GraphLegend';
import { formatMoney, formatNumber, formatPercent, formatTime } from '@/utils/format';
import { agentStatusLabel, modelStatus } from '@/utils/labels';

const allRelations = new Set(ALL_RELATIONS);

export default function OverviewPage() {
  const { sim } = useSimulation();
  const dash = useScenarioQuery(qk.dashboard, (s) => api.getDashboard(s));
  const activity = useScenarioQuery(qk.activity, (s) => api.listAgentActivity(s));
  const alerts = useScenarioQuery(qk.alerts, (s) => api.listAlerts(s));
  const campaigns = useScenarioQuery(qk.campaigns, (s) => api.listCampaigns(s));
  const system = useQuery({ queryKey: qk.system, queryFn: () => api.getSystemStatus(), refetchInterval: 8000 });
  const active = campaigns.data?.find((c) => c.status !== 'closed') ?? campaigns.data?.[0];
  const graph = useScenarioQuery((s) => qk.graph(s, active?.id ?? ''), (s) => api.getGraph(s, active!.id), { enabled: !!active });

  const d = dash.data;
  const loading = dash.isPending && dash.fetchStatus !== 'idle';
  const notStarted = sim?.status === 'idle' && (d?.transactionsAnalyzed ?? 0) === 0;

  return (
    <>
      <PageHeader
        eyebrow="Supervision"
        title="Vue d'ensemble"
        description="État de la banque simulée, de la surveillance JARVIS et des protections actives."
        actions={
          <>
            <MockNotice compact />
            <SimulationControls size="md" />
          </>
        }
      />

      {notStarted && (
        <div className="mb-5 flex flex-wrap items-center gap-4 rounded-xl border border-jarvis/30 bg-jarvis-soft p-4">
          <Radar className="h-6 w-6 shrink-0 text-jarvis" aria-hidden />
          <div className="min-w-0 flex-1">
            {DATA_MODE === 'api' ? (
              <p className="text-sm font-semibold text-ink">
                Aucun rejeu en cours — {formatNumber(sim?.accountsCount)} comptes seront simulés au démarrage ({sim?.randomSeed ? 'graine tirée au hasard' : `graine ${sim?.seed ?? '—'}`},{' '}
                {sim?.agentMode === 'llm' ? 'fournisseur LLM' : 'mode déterministe'})
              </p>
            ) : (
              <p className="text-sm font-semibold text-ink">Simulation prête — {formatNumber(sim?.accountsCount)} comptes synthétiques générés</p>
            )}
            <p className="text-xs text-ink-muted">Démarrez la simulation pour observer le flux transactionnel, puis l'apparition de la campagne de fraude.</p>
          </div>
          <Link to="/demo" className="text-sm font-medium text-jarvis hover:underline">
            {DATA_MODE === 'api' ? 'Configurer le rejeu' : 'Choisir un scénario'} <ArrowRight className="inline h-4 w-4" aria-hidden />
          </Link>
        </div>
      )}

      {sim?.scenarioId && sim.status !== 'idle' && (
        <div className="mb-5">
          <StageProgress stageIndex={sim.stageIndex} active={sim.status === 'running' || sim.status === 'paused'} />
        </div>
      )}

      {dash.isError && !d ? (
        <Card>
          <ErrorState error={dash.error} onRetry={() => dash.refetch()} />
        </Card>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <StatCard loading={loading} label="Comptes surveillés" value={formatNumber(d?.accountsMonitored)} icon={<Users className="h-4 w-4" />} tone="primary" />
          <StatCard loading={loading} label="Transactions analysées" value={formatNumber(d?.transactionsAnalyzed)} icon={<ArrowLeftRight className="h-4 w-4" />} tone="primary" />
          <StatCard loading={loading} label="Anomalies détectées" value={formatNumber(d?.anomaliesDetected)} icon={<Activity className="h-4 w-4" />} tone="watch" />
          <StatCard loading={loading} label="Campagnes suspectées" value={formatNumber(d?.campaignsSuspected)} icon={<Network className="h-4 w-4" />} tone="high" />
          <StatCard loading={loading} label="Comptes exposés" value={formatNumber(d?.exposedAccounts)} icon={<AlertOctagon className="h-4 w-4" />} tone="high" hint="Exposition ≠ compromission" />
          <StatCard
            loading={loading}
            label="Protections actives"
            value={formatNumber(d?.activeProtections)}
            icon={<ShieldCheck className="h-4 w-4" />}
            tone="jarvis"
            hint={d?.appliedProtections != null && sim?.status !== 'idle' ? `${formatNumber(d.appliedProtections)} appliquée${d.appliedProtections > 1 ? 's' : ''} pendant le rejeu` : undefined}
          />
          <StatCard loading={loading} label="Transactions suspendues" value={formatNumber(d?.heldTransactions)} icon={<Ban className="h-4 w-4" />} tone="jarvis" hint="Suspendues ou bloquées par auth." />
          <StatCard loading={loading} label="Montant frauduleux évité" value={formatMoney(d?.prevented, { compact: true })} icon={<CircleDollarSign className="h-4 w-4" />} tone="ok" hint="Montant simulé" />
          {/* Le backend ne fournit pas ce taux (étiquettes réservées à son évaluateur) : carte masquée en mode API. */}
          {DATA_MODE !== 'api' && (
            <StatCard loading={loading} label="Transactions légitimes réussies" value={formatPercent(d?.legitSuccessRate)} icon={<CheckCircle2 className="h-4 w-4" />} tone="ok" />
          )}
          <StatCard
            loading={system.isPending}
            label="État de JARVIS"
            value={<span className="font-sans text-xl">{agentStatusLabel[system.data?.agent.status ?? 'idle']}</span>}
            icon={<Radar className="h-4 w-4" />}
            tone={system.data?.agent.status === 'degraded' ? 'watch' : 'jarvis'}
            hint={system.data ? modelStatus(system.data.model.engine, system.data.model.available).label : undefined}
          />
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Card title="Activité transactionnelle" subtitle={DATA_MODE === 'api' ? 'Volume et anomalies par tranche de 6 h (horloge simulée du rejeu)' : 'Volume et anomalies par fenêtre de 5 s'} className="xl:col-span-2">
          <QueryView
            query={dash}
            isEmpty={(x) => x.series.length === 0}
            empty={<EmptyState title="Aucune activité pour le moment" description="Les courbes apparaîtront dès le démarrage de la simulation." icon={<Activity className="h-5 w-5" />} />}
          >
            {(x) => (
              <TimeSeriesChart
                data={x.series}
                xKey="t"
                xFormatter={(v) => (DATA_MODE === 'api' ? new Date(v).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : formatTime(v))}
                ariaLabel="Évolution du volume de transactions et des anomalies"
                series={[
                  { key: 'volume', name: 'Transactions', color: chartColors.primary },
                  { key: 'anomalies', name: 'Anomalies', color: chartColors.high },
                  { key: 'protections', name: 'Protections actives', color: chartColors.jarvis },
                ]}
              />
            )}
          </QueryView>
        </Card>
        <Card
          title="Activité JARVIS"
          subtitle="Dernières actions de l'agent"
          actions={
            <Link to="/jarvis" className="text-xs text-jarvis hover:underline">
              Centre de commandement
            </Link>
          }
        >
          <QueryView query={activity} isEmpty={(x) => x.length === 0} empty={<EmptyState title="Agent en veille" description="Aucune action enregistrée." />}>
            {(x) => <ActivityLog items={x.slice(0, 12)} maxHeight={260} compact />}
          </QueryView>
        </Card>
      </div>

      <Card
        className="mt-5"
        title="Cartographie des menaces"
        subtitle={active ? `Sous-graphe de la campagne ${active.id}` : 'Aucune campagne détectée'}
        actions={
          active && (
            <Link to={`/shield?campaign=${active.id}`} className="text-xs text-jarvis hover:underline">
              Ouvrir Predictive Shield
            </Link>
          )
        }
      >
        {!active ? (
          campaigns.isPending && campaigns.fetchStatus !== 'idle' ? (
            <LoadingState rows={3} />
          ) : (
            <EmptyState title="Aucune campagne suspectée" description="Le graphe se construira dès que JARVIS corrélera plusieurs incidents." icon={<Network className="h-5 w-5" />} />
          )
        ) : (
          <QueryView query={graph}>
            {(g) => (
              <div className="space-y-3">
                <ThreatGraph data={g} visibleRelations={allRelations} showTransactions={false} showProtections selectedId={null} onSelect={() => undefined} height={320} />
                <GraphLegend />
              </div>
            )}
          </QueryView>
        )}
      </Card>

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3">
        <Card
          title="Alertes récentes"
          actions={
            <Link to="/alerts" className="text-xs text-jarvis hover:underline">
              Toutes les alertes
            </Link>
          }
        >
          <QueryView query={alerts} isEmpty={(x) => x.length === 0} empty={<EmptyState title="Aucune alerte SOC" description="Les alertes émises par JARVIS apparaîtront ici." />}>
            {(x) => (
              <ul>
                {x.slice(0, 5).map((a) => (
                  <AlertRow key={a.id} alert={a} />
                ))}
              </ul>
            )}
          </QueryView>
        </Card>
        <Card title="Répartition des niveaux de risque">
          <QueryView query={dash}>{(x) => <RiskDonut distribution={x.riskDistribution} />}</QueryView>
        </Card>
        <Card title="Continuité bancaire" subtitle="Services bancaires simulés" className="lg:col-span-2 xl:col-span-1">
          <QueryView query={system}>
            {(s) => (
              <ul className="space-y-2">
                {s.services.map((sv) => (
                  <li key={sv.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2 text-ink">
                      <Server className="h-4 w-4 shrink-0 text-ink-faint" aria-hidden />
                      <span className="truncate">{sv.name}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {sv.latencyMs != null && <span className="font-mono text-xs text-ink-faint">{sv.latencyMs} ms</span>}
                      <Badge tone={sv.status === 'operational' ? 'ok' : sv.status === 'degraded' ? 'watch' : 'critical'} dot>
                        {sv.status === 'operational' ? 'Opérationnel' : sv.status === 'degraded' ? 'Dégradé' : 'Indisponible'}
                      </Badge>
                    </span>
                  </li>
                ))}
                {DATA_MODE !== 'api' && (
                  <li className="mt-3 flex items-center justify-between border-t border-panel-line pt-3 text-sm">
                    <span className="text-ink-muted">Opérations légitimes réussies</span>
                    <span className="font-mono text-ok">{formatPercent(d?.legitSuccessRate)}</span>
                  </li>
                )}
              </ul>
            )}
          </QueryView>
        </Card>
      </div>
    </>
  );
}
