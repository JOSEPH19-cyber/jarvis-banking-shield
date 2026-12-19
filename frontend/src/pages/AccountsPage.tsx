import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { api } from '@/api';
import { qk } from '@/api/queryKeys';
import { useScenarioQuery } from '@/hooks/useScenarioQuery';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/common/Card';
import { Drawer } from '@/components/common/Drawer';
import { Field, SelectInput, TextInput } from '@/components/common/Fields';
import { EmptyState, QueryView } from '@/components/common/States';
import { DefinitionList, MockNotice, Mono, ScoreBar, SectionTitle } from '@/components/common/Misc';
import { ProtectionBadge, RiskBadge, TxStatusBadge } from '@/components/common/Badge';
import { DataTable, type Column } from '@/components/tables/DataTable';
import { Pagination } from '@/components/tables/Pagination';
import type { Account, AccountQuery, RiskLevel } from '@/types';
import { channelLabel, protectionLabel, riskLabel, riskOrder } from '@/utils/labels';
import { formatDateTime, formatMoney, formatTime } from '@/utils/format';

const segmentLabel = { particulier: 'Particulier', pme: 'PME', entreprise: 'Entreprise' } as const;

const columns: Column<Account>[] = [
  { key: 'id', header: 'Identifiant', render: (a) => <Mono>{a.id}</Mono> },
  {
    key: 'profile',
    header: 'Profil comportemental',
    render: (a) => (
      <span className="text-xs text-ink-muted">
        {a.profile ? (
          <>
            {segmentLabel[a.profile.segment]} · ≈ {formatMoney(a.profile.avgAmount, { compact: true })} · {a.profile.homeRegion}
          </>
        ) : (
          <span className="font-mono">{a.profileRef ?? '—'}</span>
        )}
      </span>
    ),
    hideBelow: 'md',
  },
  { key: 'risk', header: 'Risque', render: (a) => <RiskBadge level={a.riskLevel} /> },
  { key: 'anom', header: 'Anomalies', render: (a) => <Mono>{a.anomalyCount}</Mono>, className: 'text-right', hideBelow: 'sm' },
  { key: 'camp', header: 'Campagnes', render: (a) => (a.campaignIds.length ? <Mono className="text-jarvis">{a.campaignIds.join(', ')}</Mono> : <span className="text-ink-faint">—</span>), hideBelow: 'lg' },
  { key: 'exp', header: "Indice d'exposition", render: (a) => (a.exposureIndex != null ? <ScoreBar value={a.exposureIndex} max={100} label="Indice d'exposition" /> : <span className="text-ink-faint">—</span>), hideBelow: 'sm' },
  { key: 'prot', header: 'Protection', render: (a) => <ProtectionBadge kind={a.protection?.status === 'active' ? a.protection.kind : null} /> },
];

export default function AccountsPage() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [risk, setRisk] = useState<RiskLevel | ''>('');
  const [scope, setScope] = useState<'all' | 'exposed' | 'protected'>('all');
  const [page, setPage] = useState(1);
  const selected = params.get('account');
  useEffect(() => setPage(1), [search, risk, scope]);

  const query: AccountQuery = useMemo(
    () => ({ search: search || undefined, risk, exposedOnly: scope === 'exposed', protectedOnly: scope === 'protected', page, pageSize: 15 }),
    [search, risk, scope, page],
  );
  const list = useScenarioQuery((s) => qk.accounts(s, query), (s) => api.listAccounts(s, query));
  const detail = useScenarioQuery((s) => qk.account(s, selected ?? ''), (s) => api.getAccount(s, selected!), { enabled: !!selected, keepPrevious: false });

  const open = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('account', id);
    else next.delete('account');
    setParams(next, { replace: true });
  };

  return (
    <>
      <PageHeader
        eyebrow="Menaces"
        title="Comptes clients"
        description="Comptes synthétiques pseudonymisés — aucune donnée personnelle réelle."
        actions={<MockNotice compact />}
      />
      <Card>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" role="search" aria-label="Filtrer les comptes">
          <Field label="Recherche" htmlFor="acc-search">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-ink-faint" aria-hidden />
              <TextInput id="acc-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ACC-00042" className="pl-8" />
            </div>
          </Field>
          <Field label="Niveau de risque" htmlFor="acc-risk">
            <SelectInput id="acc-risk" value={risk} onChange={(e) => setRisk(e.target.value as RiskLevel | '')}>
              <option value="">Tous</option>
              {riskOrder.map((r) => (
                <option key={r} value={r}>
                  {riskLabel[r]}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field label="Périmètre" htmlFor="acc-scope">
            <SelectInput id="acc-scope" value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}>
              <option value="all">Tous les comptes</option>
              <option value="exposed">Comptes exposés</option>
              <option value="protected">Protection active</option>
            </SelectInput>
          </Field>
        </div>
      </Card>

      <Card className="mt-5" title="Comptes surveillés" subtitle="Triés par niveau de risque puis par indice d'exposition">
        <QueryView query={list} isEmpty={(p) => p.items.length === 0} empty={<EmptyState title="Aucun compte ne correspond" description="Modifiez les filtres." />}>
          {(p) => (
            <>
              <DataTable caption="Comptes clients synthétiques" columns={columns} rows={p.items} rowKey={(a) => a.id} onRowClick={(a) => open(a.id)} rowLabel={(a) => `Ouvrir le compte ${a.id}`} />
              <Pagination page={p.page} pageSize={p.pageSize} total={p.total} onChange={setPage} />
            </>
          )}
        </QueryView>
      </Card>

      <Drawer open={!!selected} onClose={() => open(null)} title={selected ? `Compte ${selected}` : ''} subtitle="Identifiant pseudonyme — données synthétiques">
        <QueryView query={detail}>
          {(a) => (
            <div>
              <DefinitionList
                items={[
                  { label: 'Niveau de risque', value: <RiskBadge level={a.riskLevel} /> },
                  { label: "Indice d'exposition", value: a.exposureIndex != null ? <Mono>{a.exposureIndex} / 100</Mono> : '—' },
                  { label: 'Anomalies', value: <Mono>{a.anomalyCount}</Mono> },
                  {
                    label: 'Campagnes associées',
                    value: a.campaignIds.length
                      ? a.campaignIds.map((c) => (
                          <Link key={c} to={`/campaigns/${c}`} className="mr-2 font-mono text-jarvis hover:underline">
                            {c}
                          </Link>
                        ))
                      : '—',
                  },
                  { label: 'Protection active', value: a.protection?.status === 'active' ? protectionLabel[a.protection.kind] : 'Aucune' },
                  { label: 'Expiration', value: a.protection?.status === 'active' ? formatDateTime(a.protection.expiresAt) : '—' },
                ]}
              />
              <SectionTitle>Profil comportemental</SectionTitle>
              {a.profile ? (
                <DefinitionList
                  items={[
                    { label: 'Segment', value: segmentLabel[a.profile.segment] },
                    { label: 'Montant moyen', value: <Mono>{formatMoney(a.profile.avgAmount)}</Mono> },
                    { label: 'Canaux habituels', value: a.profile.usualChannels.map((c) => channelLabel[c]).join(', ') },
                    { label: 'Horaires habituels', value: `${a.profile.usualHours[0]} h – ${a.profile.usualHours[1]} h` },
                    { label: 'Opérations / mois', value: a.profile.monthlyTxCount },
                    { label: 'Bénéficiaires connus', value: a.profile.knownBeneficiaries },
                  ]}
                />
              ) : (
                <p className="text-sm text-ink-muted">
                  Profil détaillé non exposé par le backend
                  {a.profileRef && (
                    <>
                      {' '}
                      — référence <Mono>{a.profileRef}</Mono>
                    </>
                  )}
                  .
                </p>
              )}
              {a.exposure && (
                <>
                  <SectionTitle>Exposition</SectionTitle>
                  <ul className="list-inside list-disc text-sm text-ink">
                    {a.exposure.reasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                  <p className="mt-1 text-xs text-ink-muted">Une exposition préventive ne signifie pas que le compte est compromis.</p>
                </>
              )}
              <SectionTitle>Historique des interventions</SectionTitle>
              {a.interventions.length === 0 ? (
                <p className="text-sm text-ink-muted">Aucune intervention.</p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {a.interventions.map((i, k) => (
                    <li key={k} className="flex gap-3">
                      <Mono className="shrink-0 text-xs text-ink-faint">{formatTime(i.at)}</Mono>
                      <span className="text-ink">{i.label}</span>
                    </li>
                  ))}
                </ul>
              )}
              <SectionTitle>Historique des transactions</SectionTitle>
              {a.recentTransactions.length === 0 ? (
                <p className="text-sm text-ink-muted">Aucune transaction sur la période simulée.</p>
              ) : (
                <ul className="divide-y divide-panel-line/50">
                  {a.recentTransactions.map((t) => (
                    <li key={t.id} className="flex flex-wrap items-center gap-2 py-1.5 text-sm">
                      <Link to={`/transactions?tx=${t.id}`} className="font-mono text-ink hover:text-jarvis">
                        {t.id}
                      </Link>
                      <Mono className="text-ink-muted">{formatMoney(t.amount)}</Mono>
                      <span className="ml-auto flex items-center gap-1.5">
                        <RiskBadge level={t.riskLevel} />
                        <TxStatusBadge status={t.status} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </QueryView>
      </Drawer>
    </>
  );
}
