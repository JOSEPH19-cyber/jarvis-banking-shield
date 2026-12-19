import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BellRing, Check, MessageSquareText, ShieldAlert } from 'lucide-react';
import { api } from '@/api';
import { qk } from '@/api/queryKeys';
import { useScenarioQuery } from '@/hooks/useScenarioQuery';
import { useSimulation } from '@/features/simulation/SimulationProvider';
import { useRole } from '@/features/simulation/roles';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/common/Card';
import { Tabs } from '@/components/common/Tabs';
import { Button } from '@/components/common/Button';
import { EmptyState, QueryView } from '@/components/common/States';
import { MockNotice, Mono } from '@/components/common/Misc';
import { Badge, SeverityBadge } from '@/components/common/Badge';
import { DataTable, type Column } from '@/components/tables/DataTable';
import type { ClientNotification } from '@/types';
import { formatDateTime, formatTime } from '@/utils/format';

const channelName = { sms: 'SMS', email: 'E-mail', push: 'Notification push' } as const;

const notifColumns: Column<ClientNotification>[] = [
  { key: 'time', header: 'Date', render: (n) => <Mono className="text-ink-muted">{formatTime(n.at)}</Mono> },
  { key: 'to', header: 'Destinataire synthétique', render: (n) => <Mono>{n.recipientId}</Mono> },
  { key: 'reason', header: 'Motif', render: (n) => <span className="text-ink">{n.reason}</span> },
  { key: 'channel', header: 'Canal simulé', render: (n) => <span className="text-ink-muted">{n.channel ? channelName[n.channel] : 'Non transmis'}</span>, hideBelow: 'sm' },
  { key: 'content', header: 'Contenu', render: (n) => <p className="max-w-md whitespace-normal text-xs text-ink-muted">{n.content}</p>, hideBelow: 'lg' },
  {
    key: 'status',
    header: "Statut d'émission",
    render: (n) => <Badge tone={n.status === 'sent_simulated' ? 'ok' : n.status === 'queued' ? 'watch' : 'critical'}>{n.status === 'sent_simulated' ? 'Émise (simulée)' : n.status === 'queued' ? 'En file' : 'Échec'}</Badge>,
  },
];

export default function AlertsPage() {
  const [tab, setTab] = useState<'soc' | 'clients'>('soc');
  const { scenarioId } = useSimulation();
  const { can } = useRole();
  const qc = useQueryClient();
  const alerts = useScenarioQuery(qk.alerts, (s) => api.listAlerts(s));
  const notifs = useScenarioQuery(qk.notifications, (s) => api.listNotifications(s));
  const [openNotif, setOpenNotif] = useState<string | null>(null);
  const ack = useMutation({
    mutationFn: (id: string) => api.acknowledgeAlert(scenarioId!, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.alerts(scenarioId!) }),
  });

  return (
    <>
      <PageHeader
        eyebrow="Communication"
        title="Alertes et notifications"
        description="Alertes destinées au SOC et notifications destinées aux clients, présentées séparément."
        actions={<MockNotice compact />}
      />
      <div className="mb-4">
        <Tabs
          label="Type de message"
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'soc', label: <span className="flex items-center gap-1.5"><ShieldAlert className="h-4 w-4" aria-hidden /> Alertes SOC</span>, count: alerts.data?.length },
            { key: 'clients', label: <span className="flex items-center gap-1.5"><MessageSquareText className="h-4 w-4" aria-hidden /> Notifications clients</span>, count: notifs.data?.length },
          ]}
        />
      </div>

      {tab === 'soc' ? (
        <QueryView
          query={alerts}
          isEmpty={(x) => x.length === 0}
          empty={
            <Card>
              <EmptyState icon={<BellRing className="h-5 w-5" />} title="Aucune alerte SOC" description="JARVIS transmettra ici ses alertes avec leurs preuves et les mesures entreprises." />
            </Card>
          }
        >
          {(x) => (
            <ul className="space-y-3">
              {x.map((a) => (
                <li key={a.id}>
                  <article className={`rounded-xl border bg-panel p-4 shadow-panel ${a.acknowledged ? 'border-panel-line opacity-75' : a.severity === 'critical' ? 'border-critical/50' : 'border-panel-line'}`} aria-labelledby={`${a.id}-t`}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <SeverityBadge severity={a.severity} />
                          <Mono className="text-xs text-ink-faint">{a.id}</Mono>
                          <time className="text-xs text-ink-muted" dateTime={a.at}>{formatDateTime(a.at)}</time>
                          {a.campaignId && (
                            <Link to={`/campaigns/${a.campaignId}`} className="font-mono text-xs text-jarvis hover:underline">
                              {a.campaignId}
                            </Link>
                          )}
                        </div>
                        <h2 id={`${a.id}-t`} className="mt-1.5 text-base font-semibold text-ink">{a.title}</h2>
                        <p className="mt-1 text-sm text-ink-muted">{a.summary}</p>
                      </div>
                      {a.acknowledged ? (
                        <Badge tone="ok">Prise en compte</Badge>
                      ) : (
                        <Button size="sm" icon={<Check className="h-3.5 w-3.5" />} onClick={() => ack.mutate(a.id)} loading={ack.isPending && ack.variables === a.id} disabled={!can('ack_alerts')}>
                          Prendre en compte
                        </Button>
                      )}
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div>
                        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Preuves</h3>
                        {a.evidence.length ? (
                          <ul className="mt-1 flex flex-wrap gap-1.5">{a.evidence.map((e) => <li key={e}><Badge className="font-mono">{e}</Badge></li>)}</ul>
                        ) : (
                          <p className="text-xs text-ink-faint">—</p>
                        )}
                      </div>
                      <div>
                        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Mesures entreprises</h3>
                        {a.measures.length ? (
                          <ul className="mt-1 list-inside list-disc text-xs text-ink">{a.measures.map((m) => <li key={m}>{m}</li>)}</ul>
                        ) : (
                          <p className="text-xs text-ink-faint">—</p>
                        )}
                      </div>
                    </div>
                  </article>
                </li>
              ))}
            </ul>
          )}
        </QueryView>
      ) : (
        <Card title="Notifications clients" subtitle="Aucun SMS ni message réel n'est envoyé par le prototype : toutes les émissions sont simulées.">
          <QueryView query={notifs} isEmpty={(x) => x.length === 0} empty={<EmptyState title="Aucune notification client" description="Les clients concernés reçoivent, si nécessaire, une notification simulée." />}>
            {(x) => (
              <>
                <DataTable caption="Notifications clients simulées" columns={notifColumns} rows={x} rowKey={(n) => n.id} onRowClick={(n) => setOpenNotif(openNotif === n.id ? null : n.id)} rowLabel={(n) => `Afficher le contenu de la notification ${n.id}`} />
                {openNotif && (
                  <div className="mt-3 rounded-lg border border-panel-line bg-night/50 p-3 text-sm text-ink lg:hidden" role="region" aria-label="Contenu de la notification">
                    {x.find((n) => n.id === openNotif)?.content}
                  </div>
                )}
              </>
            )}
          </QueryView>
        </Card>
      )}
    </>
  );
}
