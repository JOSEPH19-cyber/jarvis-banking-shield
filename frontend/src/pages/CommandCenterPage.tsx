import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BrainCircuit, CalendarClock, FileSearch, Target, Wrench, Info } from 'lucide-react';
import { api } from '@/api';
import { errorMessage } from '@/api/errors';
import { qk } from '@/api/queryKeys';
import { useScenarioQuery } from '@/hooks/useScenarioQuery';
import { useSimulation } from '@/features/simulation/SimulationProvider';
import { useRole } from '@/features/simulation/roles';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/common/Card';
import { Badge } from '@/components/common/Badge';
import { Tabs } from '@/components/common/Tabs';
import { EmptyState, QueryView } from '@/components/common/States';
import { MockNotice, Mono } from '@/components/common/Misc';
import { SelectInput } from '@/components/common/Fields';
import { AgentCycle } from '@/components/jarvis/AgentCycle';
import { ActivityLog, activityKindLabel } from '@/components/jarvis/ActivityLog';
import { SimulationControls } from '@/components/jarvis/SimulationControls';
import { DecisionCard } from '@/features/agent/DecisionCard';
import type { AgentActivityKind, Decision } from '@/types';
import { agentStatusLabel, modelStatus, phaseLabel } from '@/utils/labels';
import { formatTime } from '@/utils/format';

type DecisionTab = 'pending' | 'authorized' | 'refused' | 'executed';

export default function CommandCenterPage() {
  const { scenarioId } = useSimulation();
  const { can } = useRole();
  const qc = useQueryClient();
  const agent = useScenarioQuery(qk.agent, (s) => api.getAgentState(s));
  const activity = useScenarioQuery(qk.activity, (s) => api.listAgentActivity(s));
  const [tab, setTab] = useState<DecisionTab>('pending');
  const [kind, setKind] = useState<AgentActivityKind | ''>('');
  const [resolveError, setResolveError] = useState<string | null>(null);

  const resolve = useMutation({
    mutationFn: ({ id, approve }: { id: string; approve: boolean }) => api.resolveDecision(scenarioId!, id, approve),
    onSuccess: () => {
      setResolveError(null);
      qc.invalidateQueries({ predicate: (q) => ['agent', 'activity', 'protections', 'transactions', 'dashboard', 'graph', 'accounts'].includes(String(q.queryKey[0])) });
    },
    onError: (e) => setResolveError(errorMessage(e)),
  });

  const groups = useMemo(() => {
    const ds = agent.data?.decisions ?? [];
    return {
      // Plus anciennes d'abord : les nouvelles décisions s'ajoutent en bas sans déplacer celles en cours de lecture
      pending: ds.filter((d) => d.status === 'pending_human' || d.status === 'proposed').reverse(),
      authorized: ds.filter((d) => d.status === 'authorized'),
      refused: ds.filter((d) => d.status === 'refused'),
      executed: ds.filter((d) => d.status === 'executed'),
    } satisfies Record<DecisionTab, Decision[]>;
  }, [agent.data]);

  const log = useMemo(() => (activity.data ?? []).filter((a) => !kind || a.kind === kind), [activity.data, kind]);
  const a = agent.data;

  return (
    <>
      <PageHeader
        eyebrow="Agent IA"
        title="Centre de commandement JARVIS"
        description="Suivez le cycle de l'agent, ses preuves, ses décisions et leurs résultats."
        actions={
          <>
            <MockNotice compact />
            <SimulationControls size="md" />
          </>
        }
      />

      <Card title="Cycle de fonctionnement" subtitle="Observer — Comprendre — Anticiper — Agir — Vérifier">
        <AgentCycle phase={a?.phase ?? 'idle'} />
      </Card>

      <QueryView query={agent}>
        {(ag) => (
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <InfoTile icon={<BrainCircuit className="h-4 w-4" />} label="État actuel">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={ag.status === 'active' ? 'jarvis' : ag.status === 'degraded' ? 'watch' : 'neutral'} dot>
                  {agentStatusLabel[ag.status]}
                </Badge>
                <Badge tone="neutral">Phase : {phaseLabel[ag.phase]}</Badge>
                <Badge tone={ag.mode === 'auto' ? 'primary' : 'watch'}>{ag.mode === 'auto' ? 'Automatique' : 'Manuel'}</Badge>
              </div>
              {(() => {
                const m = modelStatus(ag.engine, ag.modelAvailable);
                return <p className={`mt-2 text-xs ${m.warning ? 'text-watch' : 'text-ink-muted'}`}>{m.label}</p>;
              })()}
            </InfoTile>
            <InfoTile icon={<Target className="h-4 w-4" />} label="Campagne en cours d'analyse">
              {ag.currentCampaignId ? (
                <Link to={`/campaigns/${ag.currentCampaignId}`} className="font-mono text-sm text-jarvis hover:underline">
                  {ag.currentCampaignId}
                </Link>
              ) : (
                <span className="text-sm text-ink-muted">Aucune</span>
              )}
            </InfoTile>
            <InfoTile icon={<Info className="h-4 w-4" />} label="Objectif opérationnel">
              <p className="text-sm text-ink">{ag.objective}</p>
            </InfoTile>
            <InfoTile icon={<CalendarClock className="h-4 w-4" />} label="Prochaine réévaluation">
              <p className="font-mono text-sm text-ink">{ag.nextReassessmentAt ? formatTime(ag.nextReassessmentAt) : '—'}</p>
            </InfoTile>
          </div>
        )}
      </QueryView>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-5">
        <div className="space-y-5 xl:col-span-3">
          <Card
            title="Décisions"
            subtitle="Proposées par JARVIS, contrôlées par le moteur de politiques"
            actions={
              <Tabs
                label="Filtrer les décisions"
                value={tab}
                onChange={setTab}
                tabs={[
                  { key: 'pending', label: 'À valider', count: groups.pending.length },
                  { key: 'authorized', label: 'Autorisées', count: groups.authorized.length },
                  { key: 'refused', label: 'Refusées', count: groups.refused.length },
                  { key: 'executed', label: 'Exécutées', count: groups.executed.length },
                ]}
              />
            }
          >
            {resolveError && <p role="alert" className="mb-3 rounded-md bg-critical-soft px-3 py-2 text-xs text-critical-ink">{resolveError}</p>}
            <QueryView query={agent}>
              {() =>
                groups[tab].length === 0 ? (
                  <EmptyState title="Aucune décision dans cette catégorie" description={tab === 'pending' ? 'Les décisions nécessitant une validation humaine apparaîtront ici.' : undefined} />
                ) : (
                  <ul className="max-h-[520px] space-y-2 overflow-y-auto pr-1">
                    {groups[tab].map((d) => (
                      <DecisionCard
                        key={d.id}
                        decision={d}
                        canApprove={can('approve_decisions')}
                        pending={resolve.isPending && resolve.variables?.id === d.id}
                        onResolve={(approve) => resolve.mutate({ id: d.id, approve })}
                      />
                    ))}
                  </ul>
                )
              }
            </QueryView>
          </Card>

          <Card title="Résultats des interventions" subtitle="Actions exécutées et résultats observés">
            <QueryView query={agent} isEmpty={(x) => x.outcomes.length === 0} empty={<EmptyState title="Aucune action exécutée" />}>
              {(x) => (
                <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                  {x.outcomes.map((o) => (
                    <li key={o.id} className="flex items-start gap-3 text-sm">
                      <Badge tone={o.result === 'success' ? 'ok' : o.result === 'partial' ? 'watch' : 'critical'}>{o.result === 'success' ? 'Succès' : o.result === 'partial' ? 'Partiel' : 'Échec'}</Badge>
                      <span className="min-w-0 flex-1 text-ink">{o.description}</span>
                      <Mono className="shrink-0 text-xs text-ink-faint">{formatTime(o.at)}</Mono>
                    </li>
                  ))}
                </ul>
              )}
            </QueryView>
          </Card>
        </div>

        <div className="space-y-5 xl:col-span-2">
          <Card
            title="Journal d'activité"
            subtitle="Justifications opérationnelles horodatées"
            actions={
              <>
                <label htmlFor="log-kind" className="sr-only">
                  Filtrer le journal
                </label>
                <SelectInput id="log-kind" value={kind} onChange={(e) => setKind(e.target.value as AgentActivityKind | '')} className="h-8 w-40 text-xs">
                  <option value="">Tous les événements</option>
                  {(Object.keys(activityKindLabel) as AgentActivityKind[]).map((k) => (
                    <option key={k} value={k}>
                      {activityKindLabel[k]}
                    </option>
                  ))}
                </SelectInput>
              </>
            }
          >
            <p className="mb-2 text-xs text-ink-muted">
              Le journal présente les preuves et justifications opérationnelles, et non le raisonnement interne du modèle de langage.
            </p>
            <QueryView query={activity} isEmpty={() => log.length === 0} empty={<EmptyState title="Aucun événement" description="Démarrez la simulation pour voir l'agent travailler." />}>
              {() => <ActivityLog items={log} maxHeight={460} />}
            </QueryView>
          </Card>

          <Card title="Preuves consultées" actions={<FileSearch className="h-4 w-4 text-ink-faint" aria-hidden />}>
            <QueryView query={agent} isEmpty={(x) => x.evidenceConsulted.length === 0} empty={<EmptyState title="Aucune preuve consultée" />}>
              {(x) => (
                <ul className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
                  {x.evidenceConsulted.map((e) => (
                    <li key={e}>
                      <Badge tone="neutral" className="font-mono">{e}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </QueryView>
          </Card>

          <Card title="Outils utilisés" actions={<Wrench className="h-4 w-4 text-ink-faint" aria-hidden />}>
            <QueryView query={agent} isEmpty={(x) => x.toolsUsed.length === 0} empty={<EmptyState title="Aucun outil sollicité" />}>
              {(x) => (
                <ul className="space-y-1.5">
                  {x.toolsUsed.map((t) => (
                    <li key={t.name} className="flex items-center justify-between text-sm">
                      <span className="text-ink">{t.name}</span>
                      <span className="font-mono text-xs text-ink-muted">{t.calls} appel{t.calls > 1 ? 's' : ''}</span>
                    </li>
                  ))}
                </ul>
              )}
            </QueryView>
          </Card>
        </div>
      </div>
    </>
  );
}

function InfoTile({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl border border-panel-line bg-panel p-4 shadow-panel">
      <p className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-ink-muted">
        <span className="text-jarvis" aria-hidden>
          {icon}
        </span>
        {label}
      </p>
      {children}
    </div>
  );
}
