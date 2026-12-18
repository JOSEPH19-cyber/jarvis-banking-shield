import { useNavigate } from 'react-router-dom';
import { Network } from 'lucide-react';
import { api } from '@/api';
import { qk } from '@/api/queryKeys';
import { useScenarioQuery } from '@/hooks/useScenarioQuery';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/common/Card';
import { EmptyState, QueryView } from '@/components/common/States';
import { MockNotice, Mono, ScoreBar } from '@/components/common/Misc';
import { CampaignStatusBadge } from '@/components/common/Badge';
import { DataTable, type Column } from '@/components/tables/DataTable';
import type { Campaign } from '@/types';
import { formatDateTime, formatMoney } from '@/utils/format';
import { campaignStatusLabel } from '@/utils/labels';
import { chartColors } from '@/components/charts/theme';

const columns: Column<Campaign>[] = [
  {
    key: 'id',
    header: 'Campagne',
    render: (c) => (
      <div className="min-w-0">
        <Mono className="text-jarvis">{c.id}</Mono>
        <p className="max-w-[18rem] truncate text-xs text-ink-muted">{c.name}</p>
      </div>
    ),
  },
  { key: 'date', header: 'Détection', render: (c) => <span className="text-ink-muted">{formatDateTime(c.detectedAt)}</span>, hideBelow: 'lg' },
  { key: 'status', header: 'Statut', render: (c) => <CampaignStatusBadge status={c.status} /> },
  { key: 'conf', header: 'Confiance', render: (c) => <ScoreBar value={c.confidence * 100} max={100} tone={chartColors.jarvis} label="Confiance opérationnelle" />, hideBelow: 'sm' },
  { key: 'acc', header: 'Comptes', render: (c) => <Mono>{c.accountIds.length}</Mono>, className: 'text-right' },
  { key: 'tx', header: 'Transactions', render: (c) => <Mono>{c.transactionIds.length}</Mono>, className: 'text-right', hideBelow: 'md' },
  { key: 'amount', header: 'Montant', render: (c) => <Mono>{formatMoney(c.amount)}</Mono>, className: 'text-right', hideBelow: 'md' },
  { key: 'exp', header: 'Exposés', render: (c) => <Mono className="text-high">{c.exposedAccountIds.length}</Mono>, className: 'text-right' },
  { key: 'prot', header: 'Mesures', render: (c) => <Mono className="text-jarvis">{c.protectionIds.length}</Mono>, className: 'text-right', hideBelow: 'lg' },
];

export default function CampaignsPage() {
  const navigate = useNavigate();
  const q = useScenarioQuery(qk.campaigns, (s) => api.listCampaigns(s));
  return (
    <>
      <PageHeader
        eyebrow="Menaces"
        title="Campagnes et incidents"
        description={`Relations entre incidents corrélés par JARVIS. Statuts : ${Object.values(campaignStatusLabel).join(', ')}.`}
        actions={<MockNotice compact />}
      />
      <Card>
        <QueryView
          query={q}
          isEmpty={(x) => x.length === 0}
          empty={<EmptyState icon={<Network className="h-5 w-5" />} title="Aucune campagne détectée" description="Une campagne candidate est créée lorsque plusieurs incidents partagent des signaux communs." />}
        >
          {(x) => (
            <DataTable
              caption="Campagnes suspectées"
              columns={columns}
              rows={x}
              rowKey={(c) => c.id}
              onRowClick={(c) => navigate(`/campaigns/${c.id}`)}
              rowLabel={(c) => `Ouvrir la fiche de la campagne ${c.id}`}
            />
          )}
        </QueryView>
      </Card>
    </>
  );
}
