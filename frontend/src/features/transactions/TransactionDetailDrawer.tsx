import { Link } from 'react-router-dom';
import { Info } from 'lucide-react';
import { api } from '@/api';
import { qk } from '@/api/queryKeys';
import { useScenarioQuery } from '@/hooks/useScenarioQuery';
import { Drawer } from '@/components/common/Drawer';
import { QueryView } from '@/components/common/States';
import { DefinitionList, Mono, ScoreBar, SectionTitle } from '@/components/common/Misc';
import { ProtectionBadge, RiskBadge, SeverityBadge, TxStatusBadge } from '@/components/common/Badge';
import { DecisionCard } from '@/features/agent/DecisionCard';
import { formatDateTime, formatMoney } from '@/utils/format';
import { channelLabel, evidenceKindLabel } from '@/utils/labels';
import { chartColors } from '@/components/charts/theme';

export function TransactionDetailDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useScenarioQuery((s) => qk.transaction(s, id ?? ''), (s) => api.getTransaction(s, id!), { enabled: !!id, keepPrevious: false });
  return (
    <Drawer open={!!id} onClose={onClose} title={id ? `Transaction ${id}` : ''} subtitle="Détail et justification de l'analyse">
      <QueryView query={q}>
        {(t) => (
          <div>
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-primary/30 bg-primary-soft px-3 py-2 text-xs text-primary-ink" role="note">
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              Une transaction inhabituelle n'est pas une fraude confirmée : le score mesure un écart au comportement de référence.
            </div>
            <DefinitionList
              items={[
                { label: 'Compte', value: <Mono>{t.accountId}</Mono> },
                { label: 'Date et heure', value: formatDateTime(t.timestamp) },
                { label: 'Montant', value: <Mono>{formatMoney(t.amount)}</Mono> },
                { label: 'Canal', value: t.channel ? channelLabel[t.channel] : 'Non transmis par le backend' },
                { label: 'Bénéficiaire', value: <Mono>{t.beneficiaryId}</Mono> },
                { label: "Score d'anomalie", value: <ScoreBar value={t.anomalyScore} label="Score d'anomalie" /> },
                { label: 'Niveau de risque', value: <RiskBadge level={t.riskLevel} /> },
                { label: 'Statut', value: <TxStatusBadge status={t.status} /> },
                { label: 'Mesure appliquée', value: <ProtectionBadge kind={t.action} /> },
                {
                  label: 'Campagne',
                  value: t.campaignId ? (
                    <Link className="font-mono text-jarvis hover:underline" to={`/campaigns/${t.campaignId}`}>
                      {t.campaignId}
                    </Link>
                  ) : (
                    '—'
                  ),
                },
              ]}
            />

            <SectionTitle>Profil de référence</SectionTitle>
            {t.profile ? (
              <DefinitionList
                items={[
                  { label: 'Segment', value: t.profile.segment },
                  { label: 'Montant moyen', value: <Mono>{formatMoney(t.profile.avgAmount)}</Mono> },
                  { label: 'Canaux habituels', value: t.profile.usualChannels.map((c) => channelLabel[c]).join(', ') },
                  { label: 'Horaires habituels', value: `${t.profile.usualHours[0]} h – ${t.profile.usualHours[1]} h` },
                  { label: 'Opérations / mois', value: t.profile.monthlyTxCount },
                  { label: 'Région', value: t.profile.homeRegion },
                ]}
              />
            ) : (
              <DefinitionList
                items={[
                  { label: 'Référence du profil', value: <Mono>{t.profileRef ?? '—'}</Mono> },
                  { label: 'Seuil du détecteur', value: <Mono>{t.threshold != null ? t.threshold.toFixed(4).replace('.', ',') : '—'}</Mono> },
                  { label: 'Appareil', value: <Mono>{t.deviceId ?? '—'}</Mono> },
                  { label: 'Explication', value: t.explanation ?? 'Opération non signalée par le détecteur.' },
                ]}
              />
            )}

            <SectionTitle>Écarts observés</SectionTitle>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Écarts entre le profil de référence et la transaction</caption>
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wide text-ink-muted">
                    <th scope="col" className="py-1 pr-3 font-medium">Critère</th>
                    <th scope="col" className="py-1 pr-3 font-medium">Attendu</th>
                    <th scope="col" className="py-1 pr-3 font-medium">Observé</th>
                    <th scope="col" className="py-1 font-medium">Écart</th>
                  </tr>
                </thead>
                <tbody>
                  {t.deviations.map((d) => (
                    <tr key={d.label} className="border-t border-panel-line/50 align-top">
                      <td className="py-2 pr-3 text-ink">{d.label}</td>
                      <td className="py-2 pr-3 text-ink-muted">{d.expected}</td>
                      <td className="py-2 pr-3 text-ink">{d.observed}</td>
                      <td className="py-2"><SeverityBadge severity={d.severity} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <SectionTitle>Facteurs explicatifs</SectionTitle>
            <ul className="space-y-2">
              {t.factors.map((f) => (
                <li key={f.label} className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-ink">{f.label}</span>
                  <ScoreBar value={f.weight} label={f.label} tone={chartColors.jarvis} />
                </li>
              ))}
            </ul>

            <SectionTitle>Preuves disponibles</SectionTitle>
            {t.evidence.length === 0 ? (
              <p className="text-sm text-ink-muted">Aucune preuve rattachée à une campagne.</p>
            ) : (
              <ul className="space-y-2">
                {t.evidence.map((e) => (
                  <li key={e.id} className="rounded-lg border border-panel-line p-2.5 text-sm">
                    <p className="text-ink">
                      <Mono className="text-jarvis">{e.id}</Mono> · {evidenceKindLabel[e.kind]} · <Mono>{e.label}</Mono>
                    </p>
                    <p className="text-xs text-ink-muted">{e.description}</p>
                  </li>
                ))}
              </ul>
            )}

            <SectionTitle>Décision prise</SectionTitle>
            {t.decision ? (
              <ul>
                <DecisionCard decision={t.decision} canApprove={false} />
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">Aucune mesure spécifique : traitement standard.</p>
            )}
          </div>
        )}
      </QueryView>
    </Drawer>
  );
}
