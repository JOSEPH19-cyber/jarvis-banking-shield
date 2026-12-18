import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { MousePointerClick } from 'lucide-react';
import { api } from '@/api';
import { qk } from '@/api/queryKeys';
import { useScenarioQuery } from '@/hooks/useScenarioQuery';
import { EmptyState, QueryView } from '@/components/common/States';
import { DefinitionList, Mono, SectionTitle } from '@/components/common/Misc';
import { Badge, RiskBadge } from '@/components/common/Badge';
import type { Campaign, GraphData, GraphNode } from '@/types';
import { formatDateTime } from '@/utils/format';
import { evidenceKindLabel, protectionLabel, relationLabel } from '@/utils/labels';

export function NodeDetailPanel({ node, graph, campaign }: { node: GraphNode | null; graph: GraphData; campaign: Campaign | undefined }) {
  if (!node)
    return (
      <EmptyState
        icon={<MousePointerClick className="h-5 w-5" />}
        title="Sélectionnez un nœud"
        description="Cliquez sur un compte, un signal ou un bénéficiaire du graphe, ou choisissez un compte dans la liste ci-dessous."
      />
    );
  const rels = graph.relations.filter((r) => r.source === node.id || r.target === node.id);
  const relList = (
    <ul className="space-y-1 text-xs">
      {rels.map((r) => {
        const other = r.source === node.id ? r.target : r.source;
        return (
          <li key={r.id} className="flex flex-wrap items-center gap-1.5">
            <Badge tone={r.kind === 'exposed_via' ? 'high' : r.kind === 'shares_signal' ? 'jarvis' : 'neutral'}>{relationLabel[r.kind]}</Badge>
            <Mono>{other}</Mono>
            <span className="text-ink-faint">· {formatDateTime(r.observedAt)}</span>
          </li>
        );
      })}
    </ul>
  );

  if (node.kind === 'account') return <AccountNode id={node.id} relations={relList} />;

  if (node.kind === 'signal') {
    const ev = campaign?.commonSignals.find((s) => s.id === node.id);
    return (
      <div>
        <p className="text-xs uppercase tracking-wide text-ink-muted">Signal commun</p>
        <p className="mt-1 font-mono text-lg text-ink">{node.label}</p>
        {ev && (
          <>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Badge tone="neutral">{evidenceKindLabel[ev.kind]}</Badge>
              {ev.benign && <Badge tone="ok">Signal bénin</Badge>}
            </div>
            <p className="mt-2 text-sm text-ink">{ev.description}</p>
            <p className="mt-1 text-xs text-ink-muted">
              Preuve <Mono>{ev.id}</Mono> · {ev.accountIds.length} comptes · observée {formatDateTime(ev.observedAt)}
            </p>
          </>
        )}
        <SectionTitle>Relations</SectionTitle>
        {relList}
      </div>
    );
  }

  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-ink-muted">{node.kind === 'transaction' ? 'Transaction' : node.kind === 'beneficiary' ? 'Bénéficiaire synthétique' : 'Campagne'}</p>
      <p className="mt-1 font-mono text-lg text-ink">{node.label}</p>
      {node.kind === 'transaction' && (
        <Link to={`/transactions?tx=${node.id}`} className="mt-1 inline-block text-sm text-jarvis hover:underline">
          Voir l'analyse de la transaction
        </Link>
      )}
      {node.kind === 'campaign' && (
        <Link to={`/campaigns/${node.id}`} className="mt-1 inline-block text-sm text-jarvis hover:underline">
          Ouvrir la fiche campagne
        </Link>
      )}
      <SectionTitle>Relations ({rels.length})</SectionTitle>
      <div className="max-h-72 overflow-y-auto">{relList}</div>
    </div>
  );
}

function AccountNode({ id, relations }: { id: string; relations: ReactNode }) {
  const q = useScenarioQuery((s) => qk.account(s, id), (s) => api.getAccount(s, id), { keepPrevious: false });
  return (
    <QueryView query={q}>
      {(a) => {
        const p = a.protection;
        return (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-lg text-ink">{a.id}</p>
              <RiskBadge level={a.riskLevel} />
            </div>
            <DefinitionList
              className="mt-3"
              items={[
                { label: "Indice d'exposition", value: a.exposureIndex != null ? <Mono>{a.exposureIndex} / 100</Mono> : '—' },
                { label: 'Anomalies', value: <Mono>{a.anomalyCount}</Mono> },
                { label: 'Protection actuelle', value: p && p.status === 'active' ? <Badge tone="jarvis">{protectionLabel[p.kind]}</Badge> : 'Aucune' },
                { label: 'Statut protection', value: p ? (p.status === 'active' ? 'Active' : p.status === 'expired' ? 'Expirée' : 'Levée') : '—' },
                { label: "Date d'application", value: p ? formatDateTime(p.appliedAt) : '—' },
                { label: "Date d'expiration", value: p ? formatDateTime(p.expiresAt) : '—' },
              ]}
            />
            {a.exposure && (
              <>
                <SectionTitle>Raisons de l'exposition</SectionTitle>
                <ul className="list-inside list-disc space-y-0.5 text-sm text-ink">
                  {a.exposure.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
                <p className="mt-1 text-xs text-ink-muted">Une exposition préventive ne signifie pas que le compte est compromis.</p>
              </>
            )}
            <SectionTitle>Relations avec la campagne</SectionTitle>
            {relations}
            <SectionTitle>Résultat des vérifications</SectionTitle>
            {p && p.verifications.length ? (
              <ul className="space-y-1 text-sm">
                {p.verifications.slice(-4).map((v, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <Badge tone={v.outcome === 'effective' ? 'ok' : v.outcome === 'no_threat' ? 'primary' : 'high'}>
                      {v.outcome === 'effective' ? 'Efficace' : v.outcome === 'no_threat' ? 'Aucune menace' : 'Menace persistante'}
                    </Badge>
                    <span className="text-xs text-ink-muted">{v.note}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">Aucune vérification enregistrée.</p>
            )}
            <SectionTitle>Historique pertinent</SectionTitle>
            {a.interventions.length ? (
              <ul className="space-y-1 text-xs">
                {a.interventions.slice(0, 6).map((h, i) => (
                  <li key={i} className="flex gap-2">
                    <Mono className="shrink-0 text-ink-faint">{formatDateTime(h.at)}</Mono>
                    <span className="text-ink">{h.label}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">Aucune intervention.</p>
            )}
            <Link to={`/accounts?account=${a.id}`} className="mt-4 inline-block text-sm text-jarvis hover:underline">
              Fiche complète du compte
            </Link>
          </div>
        );
      }}
    </QueryView>
  );
}
