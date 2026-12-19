import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api, API_BASE_URL, DATA_MODE, switchDataMode } from '@/api';
import { qk } from '@/api/queryKeys';
import { useSimulation } from '@/features/simulation/SimulationProvider';
import { useRole } from '@/features/simulation/roles';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/common/Card';
import { Button } from '@/components/common/Button';
import { Field, TextInput, Toggle } from '@/components/common/Fields';
import { getSocToken, setSocToken } from '@/api/httpService';
import { QueryView } from '@/components/common/States';
import { ConnectionDot, DefinitionList, MockNotice, Mono } from '@/components/common/Misc';
import { Badge, RiskBadge } from '@/components/common/Badge';
import { DataTable, type Column } from '@/components/tables/DataTable';
import type { SecurityPolicy } from '@/types';
import { agentStatusLabel, connectionLabel, modelStatus, protectionLabel, scenarioLabel, simulationStatusLabel } from '@/utils/labels';

const policyColumns: Column<SecurityPolicy>[] = [
  { key: 'id', header: 'Politique', render: (p) => <Mono>{p.id}</Mono> },
  { key: 'name', header: 'Mesure', render: (p) => <div className="min-w-0"><p className="text-ink">{p.measure === 'account_suspension' ? 'Suspension complète de compte' : protectionLabel[p.measure]}</p><p className="max-w-xs whitespace-normal text-xs text-ink-muted">{p.description}</p></div> },
  { key: 'risk', header: 'Niveau', render: (p) => <RiskBadge level={p.riskLevel} /> },
  { key: 'allowed', header: 'Autorisée', render: (p) => <Badge tone={p.allowed ? 'ok' : 'critical'}>{p.allowed ? 'Oui' : 'Interdite'}</Badge> },
  { key: 'human', header: 'Validation humaine', render: (p) => <Badge tone={p.requiresHuman ? 'watch' : 'neutral'}>{p.requiresHuman ? 'Requise' : 'Non'}</Badge>, hideBelow: 'sm' },
  { key: 'dur', header: 'Durée max.', render: (p) => <Mono className="text-ink-muted">{p.maxDurationMin ? `${p.maxDurationMin} min` : '—'}</Mono>, hideBelow: 'md' },
];

export default function SettingsPage() {
  const { sim, connection, stream, scenarioId } = useSimulation();
  const { can, role } = useRole();
  const qc = useQueryClient();
  const system = useQuery({ queryKey: qk.system, queryFn: () => api.getSystemStatus(), refetchInterval: 5000 });
  const [streamStats, setStreamStats] = useState({ received: 0, duplicates: 0, reconnections: 0, lastSeq: 0 });
  const isAdmin = can('change_settings');
  const isApi = DATA_MODE === 'api';
  const [socInput, setSocInput] = useState('');
  const [socSaved, setSocSaved] = useState(() => !!getSocToken());
  const saveSoc = (value: string | null) => {
    setSocToken(value);
    setSocSaved(!!getSocToken());
    setSocInput('');
    qc.invalidateQueries({ queryKey: qk.system });
  };

  useEffect(() => {
    const t = setInterval(() => setStreamStats({ received: stream.received, duplicates: stream.duplicates, reconnections: stream.reconnections, lastSeq: Math.floor(stream.lastSeq) }), 1000);
    return () => clearInterval(t);
  }, [stream]);

  const setMode = useMutation({
    mutationFn: (manual: boolean) => api.setMode(scenarioId!, manual ? 'manual' : 'auto'),
    onSuccess: () => qc.invalidateQueries({ predicate: (q) => ['system', 'agent', 'activity'].includes(String(q.queryKey[0])) }),
  });

  return (
    <>
      <PageHeader eyebrow="Système" title="Paramètres" description="Configuration, connexions, modèle IA, politiques de sécurité et informations techniques." actions={<MockNotice compact />} />
      {!isAdmin && (
        <p className="mb-4 rounded-lg border border-panel-line bg-panel px-3 py-2 text-sm text-ink-muted" role="note">
          Consultation seule : les modifications sensibles sont réservées à l'administrateur et devront être contrôlées par le backend.
        </p>
      )}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card title="Configuration de la simulation" actions={<Link to="/demo" className="text-xs text-jarvis hover:underline">Centre de démonstration</Link>}>
          <DefinitionList
            items={
              isApi
                ? [
                    { label: 'Rejeu JARVIS', value: <Mono className="break-all">{sim?.scenarioId ?? '—'}</Mono> },
                    { label: 'État', value: sim ? simulationStatusLabel[sim.status] : '—' },
                    { label: "Mode de l'agent", value: <Mono>{sim?.agentMode ?? '—'}</Mono> },
                    { label: 'Comptes simulés', value: <Mono>{sim?.accountsCount ?? '—'}</Mono> },
                    { label: 'Graine', value: <><Mono>{sim?.seed ?? '—'}</Mono> {sim?.randomSeed ? <span className="text-xs text-ink-muted">(tirée au hasard à chaque démarrage)</span> : <span className="text-xs text-ink-muted">(fixe)</span>}</> },
                    { label: 'Revue SOC interactive', value: socSaved ? 'Activée (human_review)' : 'Désactivée' },
                  ]
                : [
                    { label: 'Scénario', value: sim?.scenarioType ? scenarioLabel[sim.scenarioType] : '—' },
                    { label: 'Identifiant', value: <Mono>{sim?.scenarioId ?? '—'}</Mono> },
                    { label: 'État', value: sim ? simulationStatusLabel[sim.status] : '—' },
                    { label: 'Comptes simulés', value: <Mono>{sim?.accountsCount ?? '—'}</Mono> },
                    { label: 'Transactions / seconde', value: <Mono>{sim?.txPerTick ?? '—'}</Mono> },
                    { label: 'Vitesse', value: <Mono>×{sim?.speed ?? 1}</Mono> },
                    { label: 'Graine', value: <Mono>{sim?.seed ?? '—'}</Mono> },
                  ]
            }
          />
        </Card>

        <Card title="État des connexions">
          <DefinitionList
            items={[
              { label: 'Mode de données', value: <Badge tone={DATA_MODE === 'mock' ? 'watch' : 'ok'}>{DATA_MODE === 'mock' ? 'Mock (simulateur local)' : 'API (backend FastAPI)'}</Badge> },
              { label: 'Adresse du backend', value: <Mono>{API_BASE_URL}</Mono> },
              { label: 'Flux SSE', value: <ConnectionDot state={connection} /> },
              { label: 'Dernière séquence reçue', value: <Mono>{streamStats.lastSeq}</Mono> },
              { label: 'Événements reçus', value: <Mono>{streamStats.received}</Mono> },
              { label: 'Doublons ignorés', value: <Mono>{streamStats.duplicates}</Mono> },
              { label: 'Reconnexions', value: <Mono>{streamStats.reconnections}</Mono> },
              { label: 'État affiché', value: connectionLabel[connection] },
            ]}
          />
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button size="sm" variant={DATA_MODE === 'mock' ? 'primary' : 'secondary'} disabled={!isAdmin} onClick={() => switchDataMode(DATA_MODE === 'mock' ? 'api' : 'mock')}>
              Passer en mode {DATA_MODE === 'mock' ? 'API' : 'Mock'}
            </Button>
            <a href={`${API_BASE_URL}/docs`} target="_blank" rel="noreferrer" className="text-xs text-jarvis hover:underline">
              Documentation OpenAPI du backend
            </a>
          </div>
        </Card>

        <Card title="État du modèle IA et mode de fonctionnement">
          <QueryView query={system}>
            {(s) => (
              <>
                <DefinitionList
                  items={[
                    { label: 'Agent JARVIS', value: <Badge tone={s.agent.status === 'active' ? 'jarvis' : s.agent.status === 'degraded' ? 'watch' : 'neutral'} dot>{agentStatusLabel[s.agent.status]}</Badge> },
                    { label: 'Modèle', value: s.model.name },
                    {
                      label: 'Disponibilité',
                      value: (() => {
                        const m = modelStatus(s.model.engine, s.model.available);
                        return <Badge tone={m.tone}>{m.badge}</Badge>;
                      })(),
                    },
                    { label: 'Latence', value: <Mono>{s.model.latencyMs != null ? `${s.model.latencyMs} ms` : '—'}</Mono> },
                  ]}
                />
                <div className="mt-5 border-t border-panel-line pt-4">
                  {isApi ? (
                    <p className="text-sm text-ink-muted">
                      Le backend n’a pas de mode manuel : les suspensions sont toujours refusées en automatique et la première intervention critique peut être soumise à l’approbation SOC (voir « Contrôle SOC »).
                    </p>
                  ) : (
                    <>
                      <Toggle
                        id="manual-mode"
                        label="Mode manuel"
                        description="Toute mesure au-delà de la surveillance renforcée exige une validation humaine."
                        checked={s.mode === 'manual'}
                        disabled={!isAdmin || !scenarioId || setMode.isPending}
                        onChange={(v) => setMode.mutate(v)}
                      />
                      {setMode.isError && <p role="alert" className="mt-2 text-xs text-critical-ink">Modification refusée ou indisponible côté backend.</p>}
                    </>
                  )}
                </div>
              </>
            )}
          </QueryView>
        </Card>

        <Card title="État des services">
          <QueryView query={system}>
            {(s) => (
              <ul className="space-y-2">
                {s.services.map((sv) => (
                  <li key={sv.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-ink">{sv.name}</span>
                    <span className="flex items-center gap-2">
                      {sv.latencyMs != null && <Mono className="text-xs text-ink-faint">{sv.latencyMs} ms</Mono>}
                      <Badge tone={sv.status === 'operational' ? 'ok' : sv.status === 'degraded' ? 'watch' : 'critical'} dot>
                        {sv.status === 'operational' ? 'Opérationnel' : sv.status === 'degraded' ? 'Dégradé' : 'Indisponible'}
                      </Badge>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </QueryView>
        </Card>

        {isApi && (
          <Card title="Contrôle SOC" subtitle="Secret Bearer exigé par POST /agent/runs/{id}/approvals/{id}/approve|refuse" className="xl:col-span-2">
            <p className="mb-3 text-sm text-ink-muted">
              Saisissez le secret défini dans <Mono>JARVIS_SOC_TOKEN</Mono> côté backend (au moins 24 caractères). Il reste dans cet onglet (stockage de session) et n’est jamais écrit dans un fichier. Lorsqu’il est renseigné, les nouveaux rejeux démarrent avec la revue humaine (<Mono>human_review</Mono>) : la première intervention critique attend votre décision pendant 60 secondes dans le Centre de commandement.
            </p>
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (socInput.trim()) saveSoc(socInput);
              }}
            >
              <Field label="Secret SOC local" htmlFor="soc-token">
                <TextInput id="soc-token" type="password" autoComplete="off" value={socInput} onChange={(e) => setSocInput(e.target.value)} placeholder={socSaved ? 'Secret enregistré pour cette session' : 'Au moins 24 caractères'} disabled={!isAdmin} />
              </Field>
              <Button size="sm" variant="primary" type="submit" disabled={!isAdmin || socInput.trim().length < 24}>
                Enregistrer
              </Button>
              {socSaved && (
                <Button size="sm" type="button" disabled={!isAdmin} onClick={() => saveSoc(null)}>
                  Effacer
                </Button>
              )}
              <Badge tone={socSaved ? 'ok' : 'neutral'}>{socSaved ? 'Revue SOC activée' : 'Revue SOC désactivée'}</Badge>
            </form>
          </Card>
        )}

        <Card title="Politiques de sécurité" subtitle="Consultation — les politiques sont appliquées par le moteur de politiques du backend" className="xl:col-span-2">
          <QueryView query={system} isEmpty={(s) => s.policies.length === 0}>
            {(s) => <DataTable caption="Politiques de sécurité autorisées" columns={policyColumns} rows={s.policies} rowKey={(p) => p.id} />}
          </QueryView>
        </Card>

        <Card title="Informations techniques" className="xl:col-span-2">
          <QueryView query={system}>
            {(s) => (
              <DefinitionList
                className="lg:grid-cols-4"
                items={[
                  { label: 'Version frontend', value: <Mono>0.1.0</Mono> },
                  { label: 'Version backend', value: <Mono>{s.backend.version ?? 'inconnue'}</Mono> },
                  { label: 'Backend joignable', value: s.backend.reachable ? 'Oui' : 'Non' },
                  { label: 'Rôle courant', value: role },
                  { label: 'Stack', value: 'React · TypeScript · Vite · Tailwind CSS' },
                  { label: 'Données', value: 'TanStack Query · EventSource (SSE)' },
                  { label: 'Visualisation', value: 'Cytoscape.js · Recharts · Framer Motion' },
                  { label: 'Navigateur', value: <span className="break-all text-xs">{navigator.userAgent.split(') ')[0]})</span> },
                ]}
              />
            )}
          </QueryView>
        </Card>
      </div>
    </>
  );
}
