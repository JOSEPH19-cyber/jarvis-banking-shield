import { Link } from 'react-router-dom';
import { FileText } from 'lucide-react';
import { api } from '@/api';
import { qk } from '@/api/queryKeys';
import { useScenarioQuery } from '@/hooks/useScenarioQuery';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/common/Card';
import { EmptyState, QueryView } from '@/components/common/States';
import { MockNotice, Mono } from '@/components/common/Misc';
import { CampaignStatusBadge } from '@/components/common/Badge';
import { formatDateTime, formatMoney } from '@/utils/format';

export default function ReportsPage() {
  const q = useScenarioQuery(qk.reports, (s) => api.listReports(s));
  return (
    <>
      <PageHeader eyebrow="Communication" title="Rapports d'incidents" description="Rapports générés par JARVIS et transmis au responsable de sécurité." actions={<MockNotice compact />} />
      <QueryView
        query={q}
        isEmpty={(x) => x.length === 0}
        empty={
          <Card>
            <EmptyState icon={<FileText className="h-5 w-5" />} title="Aucun rapport généré" description="Un rapport est produit lorsque JARVIS communique sur une campagne." />
          </Card>
        }
      >
        {(x) => (
          <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {x.map((r) => (
              <li key={r.id}>
                <Link to={`/reports/${r.id}`} className="block h-full rounded-xl border border-panel-line bg-panel p-4 shadow-panel transition-colors hover:border-jarvis/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Mono className="text-jarvis">{r.id}</Mono>
                    <CampaignStatusBadge status={r.incidentStatus} />
                  </div>
                  <h2 className="mt-2 text-base font-semibold text-ink">{r.title}</h2>
                  <p className="mt-1 line-clamp-3 text-sm text-ink-muted">{r.executiveSummary}</p>
                  <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <dt className="text-ink-faint">Généré le</dt>
                      <dd className="text-ink">{formatDateTime(r.generatedAt)}</dd>
                    </div>
                    <div>
                      <dt className="text-ink-faint">Montant concerné</dt>
                      <dd className="font-mono text-ink">{formatMoney(r.amounts.atRisk)}</dd>
                    </div>
                    <div>
                      <dt className="text-ink-faint">Comptes exposés</dt>
                      <dd className="font-mono text-ink">{r.exposedAccountIds.length}</dd>
                    </div>
                  </dl>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </>
  );
}
