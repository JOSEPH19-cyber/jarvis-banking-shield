import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Pause, Play, Search, X } from 'lucide-react';
import { api, DATA_MODE } from '@/api';
import { SIM_CURRENCY } from '@/api/backend/projection';
import { qk } from '@/api/queryKeys';
import { useScenarioQuery } from '@/hooks/useScenarioQuery';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/common/Card';
import { Button } from '@/components/common/Button';
import { Field, SelectInput, TextInput } from '@/components/common/Fields';
import { EmptyState, QueryView } from '@/components/common/States';
import { MockNotice, Mono, ScoreBar } from '@/components/common/Misc';
import { ProtectionBadge, RiskBadge, TxStatusBadge } from '@/components/common/Badge';
import { DataTable, type Column } from '@/components/tables/DataTable';
import { Pagination } from '@/components/tables/Pagination';
import { TransactionDetailDrawer } from '@/features/transactions/TransactionDetailDrawer';
import type { RiskLevel, Transaction, TransactionQuery, TransactionStatus } from '@/types';
import { channelLabel, riskLabel, riskOrder, txStatusLabel } from '@/utils/labels';
import { formatMoney, formatTime, majorToMinor } from '@/utils/format';

const PAGE_SIZE = 15;

const columns: Column<Transaction>[] = [
  { key: 'id', header: 'Transaction ID', render: (t) => <Mono>{t.id}</Mono> },
  { key: 'acc', header: 'Compte', render: (t) => <Mono className="text-ink-muted">{t.accountId}</Mono> },
  { key: 'time', header: 'Date et heure', render: (t) => <Mono className="text-ink-muted">{formatTime(t.timestamp)}</Mono>, hideBelow: 'md' },
  { key: 'amount', header: 'Montant', render: (t) => <Mono>{formatMoney(t.amount)}</Mono>, className: 'text-right' },
  { key: 'channel', header: 'Canal', render: (t) => <span className="text-ink-muted">{t.channel ? channelLabel[t.channel] : 'Non transmis'}</span>, hideBelow: 'xl' },
  { key: 'benef', header: 'Bénéficiaire', render: (t) => <Mono className="text-ink-muted">{t.beneficiaryId}</Mono>, hideBelow: 'lg' },
  { key: 'score', header: "Score d'anomalie", render: (t) => <ScoreBar value={t.anomalyScore} label={`Score d'anomalie ${t.id}`} />, hideBelow: 'sm' },
  { key: 'risk', header: 'Risque', render: (t) => <RiskBadge level={t.riskLevel} /> },
  { key: 'status', header: 'Statut', render: (t) => <TxStatusBadge status={t.status} />, hideBelow: 'md' },
  { key: 'action', header: 'Action', render: (t) => <ProtectionBadge kind={t.action} />, hideBelow: 'lg' },
];

export default function TransactionsPage() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [account, setAccount] = useState(params.get('account') ?? '');
  const [risk, setRisk] = useState<RiskLevel | ''>((params.get('risk') as RiskLevel) ?? '');
  const [status, setStatus] = useState<TransactionStatus | ''>('');
  // Mode API : montants en centièmes de SIM, unité fictive du backend.
  const [currency, setCurrency] = useState(DATA_MODE === 'api' ? SIM_CURRENCY : 'USD');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [page, setPage] = useState(1);
  const [live, setLive] = useState(true);
  const selected = params.get('tx');

  // Un changement de filtre relance le direct pour ne jamais afficher une liste incohérente avec les critères
  useEffect(() => {
    setPage(1);
    setLive(true);
  }, [search, account, risk, status, min, max, currency]);

  const query: TransactionQuery = useMemo(
    () => ({
      search: search || undefined,
      accountId: account || undefined,
      risk,
      status,
      currency: min || max ? currency : undefined,
      minAmountMinor: min ? majorToMinor(Number(min), currency) : undefined,
      maxAmountMinor: max ? majorToMinor(Number(max), currency) : undefined,
      page,
      pageSize: PAGE_SIZE,
    }),
    [search, account, risk, status, currency, min, max, page],
  );

  const txs = useScenarioQuery((s) => qk.transactions(s, query), (s) => api.listTransactions(s, query), { enabled: live || page > 1 });
  const hasFilters = search || account || risk || status || min || max;

  const openTx = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('tx', id);
    else next.delete('tx');
    setParams(next, { replace: true });
  };

  const reset = () => {
    setSearch('');
    setAccount('');
    setRisk('');
    setStatus('');
    setMin('');
    setMax('');
  };

  return (
    <>
      <PageHeader
        eyebrow="Supervision"
        title="Surveillance des transactions"
        description="Flux bancaire simulé en temps réel. Sélectionnez une transaction pour consulter son analyse."
        actions={
          <>
            <MockNotice compact />
            <Button variant={live ? 'secondary' : 'primary'} onClick={() => setLive((v) => !v)} icon={live ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />} aria-pressed={!live}>
              {live ? 'Figer la liste' : 'Reprendre le direct'}
            </Button>
          </>
        }
      />

      <Card>
        <form className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7" onSubmit={(e) => e.preventDefault()} role="search" aria-label="Filtrer les transactions">
          <Field label="Recherche" htmlFor="tx-search" className="sm:col-span-2 xl:col-span-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-ink-faint" aria-hidden />
              <TextInput id="tx-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ID transaction, compte, bénéficiaire…" className="pl-8" />
            </div>
          </Field>
          <Field label="Compte" htmlFor="tx-account">
            <TextInput id="tx-account" value={account} onChange={(e) => setAccount(e.target.value)} placeholder="ACC-00042" />
          </Field>
          <Field label="Niveau de risque" htmlFor="tx-risk">
            <SelectInput id="tx-risk" value={risk} onChange={(e) => setRisk(e.target.value as RiskLevel | '')}>
              <option value="">Tous</option>
              {riskOrder.map((r) => (
                <option key={r} value={r}>
                  {riskLabel[r]}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field label="Statut" htmlFor="tx-status">
            <SelectInput id="tx-status" value={status} onChange={(e) => setStatus(e.target.value as TransactionStatus | '')}>
              <option value="">Tous</option>
              {(Object.keys(txStatusLabel) as TransactionStatus[]).map((s) => (
                <option key={s} value={s}>
                  {txStatusLabel[s]}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field label={`Montant (${currency})`} htmlFor="tx-min" className="xl:col-span-2">
            <div className="flex gap-2">
              <label htmlFor="tx-currency" className="sr-only">
                Devise du filtre
              </label>
              <SelectInput id="tx-currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-20 shrink-0">
                {DATA_MODE === 'api' ? (
                  <option value={SIM_CURRENCY}>{SIM_CURRENCY}</option>
                ) : (
                  <>
                    <option value="USD">USD</option>
                    <option value="CDF">CDF</option>
                  </>
                )}
              </SelectInput>
              <TextInput id="tx-min" type="number" min={0} inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} placeholder="Min" aria-label="Montant minimum" />
              <TextInput type="number" min={0} inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} placeholder="Max" aria-label="Montant maximum" />
            </div>
          </Field>
        </form>
        {hasFilters && (
          <div className="mt-3">
            <Button size="sm" variant="ghost" onClick={reset} icon={<X className="h-3.5 w-3.5" />}>
              Effacer les filtres
            </Button>
          </div>
        )}
      </Card>

      <Card className="mt-5" title="Flux transactionnel" subtitle={live ? 'Mise à jour progressive en direct' : 'Liste figée — reprenez le direct pour voir les nouvelles transactions'}>
        <QueryView
          query={txs}
          isEmpty={(p) => p.items.length === 0}
          empty={
            <EmptyState
              title={hasFilters ? 'Aucune transaction ne correspond aux filtres' : 'Aucune transaction pour le moment'}
              description={hasFilters ? 'Modifiez ou effacez les filtres.' : 'Démarrez la simulation pour alimenter le flux.'}
            />
          }
        >
          {(p) => (
            <>
              <DataTable
                caption="Transactions analysées par JARVIS"
                columns={columns}
                rows={p.items}
                rowKey={(t) => t.id}
                onRowClick={(t) => openTx(t.id)}
                rowLabel={(t) => `Ouvrir le détail de la transaction ${t.id}`}
                highlight={(t) => t.riskLevel === 'critical'}
              />
              <Pagination page={p.page} pageSize={p.pageSize} total={p.total} onChange={setPage} />
            </>
          )}
        </QueryView>
      </Card>

      <TransactionDetailDrawer id={selected} onClose={() => openTx(null)} />
    </>
  );
}
