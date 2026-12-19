/**
 * Projection côté client d'un rejeu JARVIS.
 *
 * Le backend publie tout l'état d'un rejeu dans un journal ordonné
 * (GET /agent/runs/{id}/stream) : lots de transactions, observations, alertes,
 * instantanés de risque, outils, plans, décisions, résultats, revues,
 * notifications, rapports et indicateurs. Cette classe rejoue ce journal et
 * expose les modèles attendus par l'interface. Aucune donnée n'est inventée :
 * un champ que le backend ne fournit pas reste vide (null, liste vide).
 */
import type {
  Account,
  AccountDetail,
  AccountQuery,
  ActionOutcome,
  AgentActivity,
  AgentActivityKind,
  AgentPhase,
  AgentState,
  Anomaly,
  Campaign,
  CampaignEvidence,
  CampaignStatus,
  ClientNotification,
  Decision,
  DashboardSummary,
  DecisionEngine,
  ExposureAssessment,
  GraphData,
  GraphNode,
  GraphNodeKind,
  GraphRelation,
  IncidentReport,
  Intervention,
  Money,
  Page,
  Protection,
  ProtectionKind,
  RelationKind,
  RiskLevel,
  SeriesPoint,
  SocAlert,
  StreamEventType,
  TimelineEvent,
  Transaction,
  TransactionDetail,
  TransactionQuery,
  TransactionStatus,
} from '@/types';
import type {
  BAgentEvent,
  BApproval,
  BCampaign,
  BDecision,
  BDetection,
  BExposure,
  BIndicators,
  BLevel,
  BNotification,
  BOutcome,
  BPlan,
  BReport,
  BReview,
  BRiskSnapshot,
  BRunMode,
} from './types';

/** Unité monétaire fictive du backend : `amount_minor` en centièmes de SIM. */
export const SIM_CURRENCY = 'SIM';
/** Seuil d'anomalie critique documenté par le backend (ARCHITECTURE.md, phase 3). */
const CRITICAL_SCORE = 0.995;

const sim = (amountMinor: number): Money => ({ amountMinor, currency: SIM_CURRENCY });

const ACTION_KIND: Record<string, ProtectionKind | null> = {
  normal: null,
  monitor: 'enhanced_monitoring',
  challenge: 'step_up_auth',
  suspend: 'transaction_hold',
};

const ACTION_LABEL: Record<BDecision['action'], string> = {
  normal: 'Fonctionnement normal',
  monitor: 'Surveillance renforcée',
  challenge: 'Authentification supplémentaire',
  suspend: 'Suspension ciblée de transaction',
  expire: 'Expiration de la protection',
  release: 'Retrait de la protection',
};

const DECISION_STATUS_LABEL: Record<BDecision['status'], string> = {
  applied: 'appliquée',
  denied: 'refusée',
  expired: 'expirée',
  released: 'retirée',
};

const LEVEL_LABEL: Record<BLevel, string> = { low: 'faible', moderate: 'modéré', high: 'élevé', critical: 'critique' };

const RELATION_KIND: Record<string, RelationKind> = {
  initiated: 'initiated',
  targets: 'paid_to',
  uses: 'shares_signal',
  correlates: 'part_of',
};

const NODE_KIND: Record<string, GraphNodeKind> = {
  account: 'account',
  transaction: 'transaction',
  campaign: 'campaign',
  beneficiary: 'beneficiary',
  device: 'signal',
};

const LEVEL_RANK: Record<RiskLevel, number> = { low: 0, moderate: 1, high: 2, critical: 3 };
const maxLevel = (a: RiskLevel, b: RiskLevel) => (LEVEL_RANK[b] > LEVEL_RANK[a] ? b : a);

const stripPrefix = (id: string) => id.slice(id.indexOf(':') + 1);
const shortId = (id: string) => (id.length > 14 ? `${id.slice(0, 10)}…` : id);
const fmtScore = (n: number) => n.toFixed(3).replace('.', ',');
const pct = (n: number) => `${Math.round(n * 100)} %`;
/** Le backend exprime l'indice d'exposition entre 0 et 1 ; l'interface l'affiche sur 100. */
const index100 = (n: number) => Math.round(n * 100);

/** Type d'événement d'interface correspondant à chaque type d'événement du journal (sert aux invalidations). */
export const KIND_TO_STREAM: Record<string, StreamEventType> = {
  transactions: 'transaction',
  observation: 'anomaly',
  alert: 'campaign',
  risk_snapshot: 'exposure',
  tool: 'agent',
  plan: 'agent',
  decision: 'protection',
  approval: 'decision',
  outcome: 'protection',
  review: 'protection',
  notification: 'notification',
  report: 'report',
  indicators: 'simulation',
  degraded: 'agent',
  error: 'agent',
};

interface TxRecord {
  outcome: BOutcome;
  seq: number;
}

function paginate<T>(items: T[], page: number, pageSize: number): Page<T> {
  const size = Math.max(1, pageSize || 25);
  const p = Math.max(1, page || 1);
  return { items: items.slice((p - 1) * size, p * size), total: items.length, page: p, pageSize: size };
}

export class RunProjection {
  readonly runId: string;
  lastSeq = 0;
  mode: BRunMode = 'fallback';
  degraded = false;
  failed = false;
  /** Instant (horloge murale du navigateur) du premier et du dernier événement reçus. */
  startedWall: number | null = null;
  endedWall: number | null = null;
  complete = false;

  private txs: TxRecord[] = [];
  private txById = new Map<string, TxRecord>();
  private detections = new Map<string, BDetection>();
  private detectionOrder: string[] = [];
  private campaigns = new Map<string, BCampaign>();
  private campaignSeq = new Map<string, number>();
  private snapshots = new Map<string, { snap: BRiskSnapshot; seq: number }>();
  private latestExposure = new Map<string, BExposure>();
  /** Comptes vus « exposés » dans au moins un instantané, par campagne : c'est ce que compte le bilan du backend. */
  private exposedEver = new Map<string, Set<string>>();
  private decisions: BDecision[] = [];
  private approvals = new Map<string, BApproval>();
  private outcomes: { outcome: BOutcome; seq: number }[] = [];
  private reviews: { review: BReview; seq: number; at: string | null }[] = [];
  private plans = new Map<string, BPlan>();
  private notifications: { n: BNotification; seq: number }[] = [];
  private reports = new Map<string, BReport>();
  private tools = new Map<string, number>();
  private activity: AgentActivity[] = [];
  private acknowledged = new Set<string>();
  indicators: BIndicators | null = null;
  /** Étape la plus avancée atteinte dans le déroulé (index dans STAGES). */
  stageIndex = 0;
  private simNow: string | null = null;

  constructor(runId: string, acknowledged: Iterable<string> = []) {
    this.runId = runId;
    this.acknowledged = new Set(acknowledged);
  }

  /** Applique un événement du journal. Renvoie false pour un doublon. */
  apply(e: BAgentEvent): boolean {
    if (e.sequence <= this.lastSeq) return false;
    this.lastSeq = e.sequence;
    this.mode = e.mode;
    const now = Date.now();
    this.startedWall ??= now;
    this.endedWall = now;
    const p = e.payload;
    switch (e.kind) {
      case 'transactions':
        for (const item of (p.items as BOutcome[]) ?? []) {
          const rec = { outcome: item, seq: e.sequence };
          if (!this.txById.has(item.evidence.event_id)) this.txs.push(rec);
          this.txById.set(item.evidence.event_id, rec);
          this.simNow = item.evidence.occurred_at;
        }
        break;
      case 'observation': {
        const d = p as unknown as BDetection;
        if (!this.detections.has(d.event_id)) this.detectionOrder.push(d.event_id);
        this.detections.set(d.event_id, d);
        this.simNow = maxIso(this.simNow, d.occurred_at);
        this.stage(1);
        this.log(e, 'observe', 'detection', `Anomalie sur ${d.account_id} : score ${fmtScore(d.score)} (seuil ${fmtScore(d.threshold)}). ${d.explanation}`, null, d.occurred_at);
        break;
      }
      case 'alert': {
        const c = p.campaign as BCampaign;
        this.campaigns.set(c.campaign_id, c);
        this.campaignSeq.set(c.campaign_id, e.sequence);
        this.stage(2);
        this.log(e, 'understand', 'correlation', `Campagne ${shortId(c.campaign_id)} confirmée : ${c.evidence_ids.length} preuves, confiance opérationnelle ${pct(c.confidence_index)}. Alerte transmise au SOC simulé.`, c.campaign_id, c.confirmed_at);
        break;
      }
      case 'risk_snapshot': {
        const s = p as unknown as BRiskSnapshot;
        const cid = s.graph?.campaign.campaign_id ?? s.exposures[0]?.campaign_id ?? null;
        if (cid) this.snapshots.set(cid, { snap: s, seq: e.sequence });
        for (const x of s.exposures) {
          if (x.status !== 'exposed') continue;
          const set = this.exposedEver.get(x.campaign_id) ?? new Set<string>();
          set.add(x.account_id);
          this.exposedEver.set(x.campaign_id, set);
        }
        for (const x of s.exposures) {
          const prev = this.latestExposure.get(x.account_id);
          if (!prev || prev.status === 'unaffected' || x.status !== 'unaffected' || prev.campaign_id === x.campaign_id) this.latestExposure.set(x.account_id, x);
        }
        this.stage(3);
        const exposed = s.exposures.filter((x) => x.status === 'exposed').length;
        const incident = s.exposures.filter((x) => x.status === 'incident').length;
        this.log(e, 'anticipate', 'correlation', `Instantané de risque : ${exposed} compte(s) exposé(s), ${incident} en incident, sur ${s.exposures.length} évalués.`, cid, s.at);
        break;
      }
      case 'tool': {
        const name = String(p.name);
        this.tools.set(name, (this.tools.get(name) ?? 0) + 1);
        const r = p.result as Record<string, unknown> | undefined;
        const denied = r && !Array.isArray(r) && r.status === 'denied' && 'reason' in r && !('action' in r);
        const phase: AgentPhase = name === 'protect' ? 'act' : name === 'exposures' || name === 'profile' ? 'anticipate' : 'understand';
        this.log(e, phase, 'tool', denied ? `Outil « ${name} » refusé : ${String(r?.reason)}` : `Outil « ${name} » consulté.`, this.currentCampaignId(), null);
        break;
      }
      case 'plan': {
        const plan = p as unknown as BPlan;
        if (plan.stage === 'completed') this.plans.set(plan.campaign_id, plan);
        const msg =
          plan.stage === 'completed'
            ? `Plan terminé : ${plan.accounts_protected?.length ?? 0} compte(s) protégé(s) sur ${plan.proposals.length} proposition(s).`
            : `Proposition : protéger ${plan.proposals.map((x) => `${x.account_id} (niveau ${LEVEL_LABEL[x.level]})`).join(', ')}.`;
        this.log(e, 'act', 'decision', msg, plan.campaign_id, null);
        break;
      }
      case 'decision': {
        const d = p as unknown as BDecision;
        this.decisions.push(d);
        if (d.status === 'applied') this.stage(4);
        if (d.status === 'released' || d.status === 'expired') this.stage(6);
        this.log(e, 'act', 'policy', `Politique : ${ACTION_LABEL[d.action]} ${DECISION_STATUS_LABEL[d.status]} pour ${d.account_id} — ${d.reason}.`, d.campaign_id, d.occurred_at);
        break;
      }
      case 'approval': {
        const a = p as unknown as BApproval;
        this.approvals.set(a.id, a);
        this.log(e, 'act', 'policy', `Demande d'approbation SOC (${a.state}) pour la transaction ${a.transaction_id} de ${a.account_id} : ${a.reason}.`, this.currentCampaignId(), null);
        break;
      }
      case 'outcome': {
        const o = p as unknown as BOutcome;
        this.outcomes.push({ outcome: o, seq: e.sequence });
        if (o.verification !== 'not_requested') this.stage(6);
        this.log(e, 'verify', 'action', `Résultat sur ${o.evidence.account_id} : ${outcomeLabel(o)}.`, this.campaignOfEvent(o.evidence.event_id) ?? this.currentCampaignId(), o.evidence.occurred_at);
        break;
      }
      case 'review': {
        const r = p as unknown as BReview;
        const at = r.evidence_id ? this.txById.get(r.evidence_id)?.outcome.evidence.occurred_at ?? null : null;
        this.reviews.push({ review: r, seq: e.sequence, at });
        const msg =
          r.result === 'released'
            ? `Protection retirée pour ${r.account_id} : ${r.reason ?? ''}.`
            : r.result === 'human_review_required'
              ? `Revue humaine requise pour ${r.account_id} : ${r.reason ?? ''}.`
              : `Réévaluation : ${r.reason ?? r.result ?? ''}.`;
        this.log(e, 'verify', r.result === 'human_review_required' ? 'policy' : 'verification', msg, this.currentCampaignId(), at);
        break;
      }
      case 'notification': {
        const n = p as unknown as BNotification;
        this.notifications.push({ n, seq: e.sequence });
        this.stage(5);
        this.log(e, 'act', 'alert', `Notification client simulée pour ${n.account_id} : ${n.reason}.`, this.campaignOfEvent(n.event_id), this.txById.get(n.event_id)?.outcome.evidence.occurred_at ?? null);
        break;
      }
      case 'report': {
        const r = p as unknown as BReport;
        this.reports.set(r.campaign_id, r);
        this.stage(5);
        this.log(e, 'verify', 'system', `Rapport d'incident généré pour la campagne ${shortId(r.campaign_id)}.`, r.campaign_id, null);
        break;
      }
      case 'indicators': {
        const i = p as unknown as BIndicators;
        this.indicators = i;
        this.log(e, 'verify', 'system', `Bilan du rejeu : ${i.transactions} opérations, ${i.campaigns} campagne(s), ${i.denied} refus de politique, ${i.exposed_accounts} compte(s) exposé(s).`, null, null);
        break;
      }
      case 'degraded':
        this.degraded = true;
        this.log(e, 'observe', 'system', `Mode dégradé : ${String(p.reason ?? '')}. Le secours déterministe prend le relais.`, null, null);
        break;
      case 'error':
        this.failed = true;
        this.log(e, 'observe', 'system', `Erreur du rejeu : ${String(p.reason ?? '')}.`, null, null);
        break;
    }
    return true;
  }

  /** Moteur de décision : un événement « degraded » signale le passage en secours après une panne du fournisseur. */
  engine(): DecisionEngine {
    if (this.degraded) return 'degraded';
    return this.mode === 'llm' ? 'model' : 'deterministic';
  }

  markComplete() {
    this.complete = true;
    this.endedWall = Date.now();
  }

  // ───────────── Construction des modèles d'interface ─────────────

  private stage(i: number) {
    if (i > this.stageIndex) this.stageIndex = i;
  }

  private log(e: BAgentEvent, phase: AgentPhase, kind: AgentActivityKind, message: string, campaignId: string | null, at: string | null) {
    this.activity.push({ id: `evt-${e.sequence}`, seq: e.sequence, at: at ?? this.simNow ?? new Date().toISOString(), phase, kind, message, campaignId });
  }

  private currentCampaignId(): string | null {
    let best: string | null = null;
    let seq = -1;
    this.campaignSeq.forEach((s, id) => {
      if (s > seq) {
        seq = s;
        best = id;
      }
    });
    return best;
  }

  private campaignOfEvent(eventId: string): string | null {
    for (const c of this.campaigns.values()) if (c.evidence_ids.includes(eventId)) return c.campaign_id;
    return null;
  }

  private txRisk(eventId: string, score: number): RiskLevel {
    const d = this.detections.get(eventId);
    if (!d?.suspect) return 'low';
    return score >= CRITICAL_SCORE ? 'critical' : 'high';
  }

  private toTransaction(rec: TxRecord): Transaction {
    const { evidence: ev, action, result, verification } = rec.outcome;
    const d = this.detections.get(ev.event_id);
    return {
      id: ev.event_id,
      seq: rec.seq,
      accountId: ev.account_id,
      timestamp: ev.occurred_at,
      amount: sim(ev.amount_minor),
      channel: d?.channel ?? null,
      beneficiaryId: ev.beneficiary_id,
      deviceId: ev.device_id,
      anomalyScore: ev.score,
      riskLevel: this.txRisk(ev.event_id, ev.score),
      status: txStatus(action, result, verification),
      action: ACTION_KIND[action] ?? null,
      campaignId: this.campaignOfEvent(ev.event_id),
    };
  }

  /** Protections : décisions appliquées, terminées par une décision d'expiration ou de retrait. */
  private buildProtections(): Protection[] {
    const ends = new Map<string, BDecision>();
    for (const d of this.decisions) if ((d.action === 'expire' || d.action === 'release') && d.protection_id) ends.set(d.protection_id, d);
    return this.decisions
      .filter((d) => d.status === 'applied' && ACTION_KIND[d.action])
      .map((d) => {
        const end = ends.get(d.id);
        const verifications = this.outcomes
          .filter(({ outcome: o }) => o.evidence.account_id === d.account_id && o.verification !== 'not_requested' && o.evidence.occurred_at >= d.occurred_at && (!end || o.evidence.occurred_at <= end.occurred_at))
          .map(({ outcome: o }) => ({
            at: o.evidence.occurred_at,
            outcome: o.verification === 'failed' ? ('effective' as const) : ('no_threat' as const),
            note: `${outcomeLabel(o)} (opération ${o.evidence.event_id})`,
          }));
        return {
          id: d.id,
          accountId: d.account_id,
          campaignId: d.campaign_id,
          kind: ACTION_KIND[d.action]!,
          riskLevel: d.level,
          status: !end ? 'active' : end.action === 'release' ? 'lifted' : 'expired',
          appliedAt: d.occurred_at,
          expiresAt: d.expires_at ?? end?.occurred_at ?? d.occurred_at,
          decisionId: d.id,
          verifications,
        } satisfies Protection;
      });
  }

  private toDecision(d: BDecision): Decision {
    const kind: Decision['kind'] = ACTION_KIND[d.action] ?? 'normal';
    return {
      id: d.id,
      at: d.occurred_at,
      campaignId: d.campaign_id,
      kind,
      target: d.transaction_id ? `${d.account_id} · ${d.transaction_id}` : d.account_id,
      summary: `${ACTION_LABEL[d.action]} — ${d.account_id} (niveau ${LEVEL_LABEL[d.level]})${d.duration_seconds ? `, ${Math.round(d.duration_seconds / 60)} min` : ''}`,
      justification: d.reason,
      evidenceIds: [...new Set(d.evidence_ids)],
      policyRule: `Politique déterministe : ${d.reason}`,
      status: d.status === 'denied' ? 'refused' : 'executed',
      decidedBy: 'policy_engine',
    };
  }

  private approvalDecision(a: BApproval): Decision {
    const status: Decision['status'] =
      a.state === 'pending' ? 'pending_human' : a.state === 'approved' ? 'authorized' : a.state === 'executed' ? 'executed' : 'refused';
    return {
      id: a.id,
      at: a.evidence[0]?.occurred_at ?? this.simNow ?? new Date().toISOString(),
      campaignId: this.currentCampaignId(),
      kind: 'transaction_hold',
      target: `${a.account_id} · ${a.transaction_id}`,
      summary: `Approbation SOC : ${a.expected_effect}`,
      justification: a.reason,
      evidenceIds: [...new Set(a.evidence.map((x) => x.event_id))],
      policyRule: `Validation humaine requise (échéance ${new Date(a.expires_unix * 1000).toLocaleTimeString('fr-FR')})`,
      status,
      decidedBy: a.reviewer ? 'human' : status === 'pending_human' ? null : 'policy_engine',
    };
  }

  private allDecisions(): Decision[] {
    const list = [...this.decisions.map((d) => this.toDecision(d)), ...[...this.approvals.values()].map((a) => this.approvalDecision(a))];
    return list.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  }

  private toActionOutcome(o: BOutcome): ActionOutcome {
    const decision = [...this.decisions].reverse().find((d) => d.account_id === o.evidence.account_id && d.status === 'applied' && d.occurred_at <= o.evidence.occurred_at);
    return {
      id: `out-${o.evidence.event_id}`,
      decisionId: decision?.id ?? '',
      at: o.evidence.occurred_at,
      result: 'success',
      description: `${o.evidence.account_id} · ${outcomeLabel(o)} (opération ${o.evidence.event_id}).`,
    };
  }

  private campaignStatus(id: string): CampaignStatus {
    if (this.reports.has(id)) return this.complete ? 'monitoring' : 'containment';
    if (this.plans.has(id)) return 'containment';
    return 'analyzing';
  }

  private campaignSignals(id: string): CampaignEvidence[] {
    const snap = this.snapshots.get(id)?.snap;
    if (!snap?.graph) return [];
    const byTarget = new Map<string, Set<string>>();
    const firstSeen = new Map<string, string>();
    for (const r of snap.graph.relations) {
      if (r.type !== 'targets' && r.type !== 'uses') continue;
      const set = byTarget.get(r.destination) ?? new Set<string>();
      set.add(r.evidence.account_id);
      byTarget.set(r.destination, set);
      firstSeen.set(r.destination, minIso(firstSeen.get(r.destination) ?? null, r.observed_at)!);
    }
    return [...byTarget.entries()]
      .filter(([, accounts]) => accounts.size >= 2)
      .map(([node, accounts]) => {
        const isDevice = node.startsWith('device:');
        return {
          id: node,
          kind: isDevice ? 'device' : 'beneficiary',
          label: stripPrefix(node),
          description: `${isDevice ? 'Appareil' : 'Bénéficiaire'} partagé par ${accounts.size} comptes du sous-graphe`,
          observedAt: firstSeen.get(node) ?? snap.at,
          accountIds: [...accounts].sort(),
        } satisfies CampaignEvidence;
      });
  }

  private campaignTimeline(c: BCampaign): TimelineEvent[] {
    const id = c.campaign_id;
    const ev: TimelineEvent[] = [];
    const evidence = c.evidence_ids.map((x) => this.detections.get(x)).filter(Boolean) as BDetection[];
    if (evidence[0]) ev.push({ at: evidence[0].occurred_at, kind: 'detection', label: `Première anomalie liée : ${evidence[0].account_id} vers ${evidence[0].beneficiary_id}` });
    ev.push({ at: c.confirmed_at, kind: 'correlation', label: `Campagne confirmée (${c.evidence_ids.length} preuves, confiance ${pct(c.confidence_index)})` });
    ev.push({ at: c.confirmed_at, kind: 'communication', label: 'Alerte transmise au SOC simulé' });
    const snap = this.snapshots.get(id)?.snap;
    if (snap) ev.push({ at: snap.at, kind: 'exposure', label: `${snap.exposures.filter((x) => x.status === 'exposed').length} compte(s) exposé(s) identifié(s)` });
    for (const d of this.decisions.filter((x) => x.campaign_id === id)) {
      ev.push({ at: d.occurred_at, kind: d.action === 'expire' || d.action === 'release' ? 'verification' : 'protection', label: `${ACTION_LABEL[d.action]} ${DECISION_STATUS_LABEL[d.status]} — ${d.account_id}` });
    }
    for (const { n } of this.notifications) {
      if (this.campaignOfEvent(n.event_id) === id) ev.push({ at: this.txById.get(n.event_id)?.outcome.evidence.occurred_at ?? c.confirmed_at, kind: 'communication', label: `Notification client simulée — ${n.account_id}` });
    }
    if (this.reports.has(id)) ev.push({ at: this.simNow ?? c.confirmed_at, kind: 'status', label: "Rapport d'incident généré" });
    return ev.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  }

  /**
   * Comptes exposés d'une campagne. Pendant le rejeu : dernier instantané.
   * Après le bilan du backend (événement « indicators ») : tous les comptes exposés au cours du rejeu,
   * pour afficher partout le chiffre du bilan.
   */
  private exposedIds(campaignId: string): string[] {
    if (this.indicators) return [...(this.exposedEver.get(campaignId) ?? [])].sort();
    const snap = this.snapshots.get(campaignId)?.snap;
    return snap ? snap.exposures.filter((x) => x.status === 'exposed').map((x) => x.account_id) : [];
  }

  private toCampaign(c: BCampaign): Campaign {
    const id = c.campaign_id;
    const evidence = c.evidence_ids.map((x) => this.detections.get(x)).filter(Boolean) as BDetection[];
    const snap = this.snapshots.get(id)?.snap;
    const exposed = this.exposedIds(id);
    const incident = snap ? snap.exposures.filter((x) => x.status === 'incident').map((x) => x.account_id) : [];
    const accountIds = [...new Set([...evidence.map((x) => x.account_id), ...incident])].sort();
    return {
      id,
      name: `Campagne ${shortId(id)}`,
      scenario: 'coordinated_fraud',
      detectedAt: c.confirmed_at,
      status: this.campaignStatus(id),
      confidence: c.confidence_index,
      accountIds,
      transactionIds: c.evidence_ids,
      amount: sim(evidence.reduce((s, x) => s + x.amount_minor, 0)),
      commonSignals: this.campaignSignals(id),
      exposedAccountIds: exposed,
      protectionIds: this.decisions.filter((d) => d.campaign_id === id && d.status === 'applied' && ACTION_KIND[d.action]).map((d) => d.id),
      timeline: this.campaignTimeline(c),
      reportId: this.reports.has(id) ? id : null,
    };
  }

  private toExposure(x: BExposure): ExposureAssessment {
    return {
      accountId: x.account_id,
      campaignId: x.campaign_id,
      exposureIndex: index100(x.index),
      riskLevel: x.status === 'incident' ? 'critical' : x.level,
      reasons: [x.reason, ...x.contributions.map((k) => `${k.family === 'device' ? 'Appareil' : 'Bénéficiaire'} ${k.value} — poids ${fmtScore(k.weight)} (rareté ${fmtScore(k.rarity)}, récence ${fmtScore(k.recency)})`)],
      relations: x.contributions.map((k) => `${k.family}:${k.value}`),
      assessedAt: x.evaluated_at,
    };
  }

  private accountIds(): string[] {
    const ids = new Set<string>(this.latestExposure.keys());
    for (const t of this.txs) ids.add(t.outcome.evidence.account_id);
    return [...ids].sort();
  }

  private toAccount(id: string, protections: Protection[]): Account {
    const exp = this.latestExposure.get(id);
    const anomalies = this.detectionOrder.filter((e) => this.detections.get(e)!.account_id === id);
    const campaignIds = [...new Set([...anomalies.map((e) => this.campaignOfEvent(e)).filter(Boolean), exp && exp.status !== 'unaffected' ? exp.campaign_id : null].filter(Boolean))] as string[];
    // Niveau du compte : statut d'exposition du backend (incident → critique, exposé → niveau calculé).
    const risk: RiskLevel = !exp || exp.status === 'unaffected' ? 'low' : exp.status === 'incident' ? 'critical' : exp.level;
    const protection = [...protections].reverse().find((p) => p.accountId === id) ?? null;
    const profileRef = anomalies.length ? this.detections.get(anomalies[anomalies.length - 1])!.profile : null;
    return {
      id,
      profile: null,
      profileRef,
      riskLevel: risk,
      anomalyCount: anomalies.length,
      campaignIds,
      exposureIndex: exp && exp.status === 'exposed' ? index100(exp.index) : null,
      protection,
    };
  }

  // ───────────── Requêtes ─────────────

  getDashboard(): DashboardSummary {
    const protections = this.buildProtections();
    const exposures = [...this.latestExposure.values()];
    const risk: Record<RiskLevel, number> = { low: 0, moderate: 0, high: 0, critical: 0 };
    const accounts = this.accountIds();
    for (const id of accounts) risk[this.toAccount(id, protections).riskLevel] += 1;
    const blocked = this.txs.filter((t) => t.outcome.result !== 'completed');
    return {
      accountsMonitored: accounts.length,
      transactionsAnalyzed: this.txs.length,
      anomaliesDetected: this.detections.size,
      campaignsSuspected: this.campaigns.size,
      exposedAccounts: this.indicators?.exposed_accounts ?? exposures.filter((x) => x.status === 'exposed').length,
      activeProtections: protections.filter((p) => p.status === 'active').length,
      // Les protections durent au plus 90 min simulées : à la fin du rejeu, aucune n'est encore active.
      appliedProtections: protections.length,
      heldTransactions: blocked.length,
      prevented: sim(blocked.reduce((s, t) => s + t.outcome.evidence.amount_minor, 0)),
      // Les étiquettes légitime/frauduleux restent dans l'évaluateur du backend : non disponible ici.
      legitSuccessRate: null,
      series: this.series(protections),
      riskDistribution: risk,
    };
  }

  /** Série temporelle sur l'horloge simulée du rejeu, par tranches de 6 heures. */
  private series(protections: Protection[]): SeriesPoint[] {
    if (!this.txs.length) return [];
    const bucket = 6 * 3600 * 1000;
    const map = new Map<number, SeriesPoint>();
    const key = (iso: string) => Math.floor(Date.parse(iso) / bucket) * bucket;
    const get = (k: number) => {
      let p = map.get(k);
      if (!p) {
        p = { t: new Date(k).toISOString(), volume: 0, anomalies: 0, protections: 0 };
        map.set(k, p);
      }
      return p;
    };
    for (const t of this.txs) get(key(t.outcome.evidence.occurred_at)).volume += 1;
    for (const d of this.detections.values()) get(key(d.occurred_at)).anomalies += 1;
    const keys = [...map.keys()].sort((a, b) => a - b);
    for (const k of keys) {
      const end = new Date(k + bucket).toISOString();
      map.get(k)!.protections = protections.filter((p) => p.appliedAt < end && (p.status === 'active' || p.expiresAt >= new Date(k).toISOString())).length;
    }
    return keys.map((k) => map.get(k)!);
  }

  listTransactions(q: TransactionQuery): Page<Transaction> {
    let items = this.txs.map((t) => this.toTransaction(t)).reverse();
    const s = q.search?.trim().toLowerCase();
    if (s) items = items.filter((t) => t.id.toLowerCase().includes(s) || t.accountId.toLowerCase().includes(s) || t.beneficiaryId.toLowerCase().includes(s));
    if (q.accountId) items = items.filter((t) => t.accountId === q.accountId);
    if (q.risk) items = items.filter((t) => t.riskLevel === q.risk);
    if (q.status) items = items.filter((t) => t.status === q.status);
    if (q.minAmountMinor != null) items = items.filter((t) => t.amount.amountMinor >= q.minAmountMinor!);
    if (q.maxAmountMinor != null) items = items.filter((t) => t.amount.amountMinor <= q.maxAmountMinor!);
    return paginate(items, q.page, q.pageSize);
  }

  getTransaction(id: string): TransactionDetail | null {
    const rec = this.txById.get(id);
    if (!rec) return null;
    const t = this.toTransaction(rec);
    const d = this.detections.get(id);
    const campaign = t.campaignId ? this.campaigns.get(t.campaignId) : null;
    const decision =
      this.decisions.find((x) => x.transaction_id === id) ??
      [...this.decisions].reverse().find((x) => x.account_id === t.accountId && x.status === 'applied' && x.occurred_at <= t.timestamp && (!x.expires_at || x.expires_at >= t.timestamp)) ??
      null;
    return {
      ...t,
      profile: null,
      profileRef: d?.profile ?? null,
      explanation: d?.explanation ?? null,
      threshold: d?.threshold ?? null,
      deviations: (d?.factors ?? []).map((f) => ({
        label: f.feature,
        expected: `Référence du profil : ${String(f.profile_reference)}`,
        observed: String(f.observed),
        severity: f.value >= 3 ? 'high' : f.value >= 1 ? 'medium' : f.value >= 0.5 ? 'low' : 'info',
      })),
      factors: (d?.factors ?? []).map((f) => ({ label: f.feature, weight: f.value })),
      evidence: campaign ? this.campaignSignals(campaign.campaign_id) : [],
      decision: decision ? this.toDecision(decision) : null,
    };
  }

  listAccounts(q: AccountQuery): Page<Account> {
    const protections = this.buildProtections();
    let items = this.accountIds().map((id) => this.toAccount(id, protections));
    const s = q.search?.trim().toLowerCase();
    if (s) items = items.filter((a) => a.id.toLowerCase().includes(s));
    if (q.risk) items = items.filter((a) => a.riskLevel === q.risk);
    if (q.protectedOnly) items = items.filter((a) => a.protection?.status === 'active');
    if (q.exposedOnly) items = items.filter((a) => a.exposureIndex != null);
    items.sort((a, b) => LEVEL_RANK[b.riskLevel] - LEVEL_RANK[a.riskLevel] || (b.exposureIndex ?? 0) - (a.exposureIndex ?? 0) || a.id.localeCompare(b.id));
    return paginate(items, q.page, q.pageSize);
  }

  getAccount(id: string): AccountDetail | null {
    if (!this.latestExposure.has(id) && !this.txs.some((t) => t.outcome.evidence.account_id === id)) return null;
    const protections = this.buildProtections();
    const a = this.toAccount(id, protections);
    const interventions: Intervention[] = [
      ...this.decisions
        .filter((d) => d.account_id === id && d.status !== 'denied')
        .map((d) => ({ at: d.occurred_at, label: `${ACTION_LABEL[d.action]} — ${d.reason}`, kind: d.action === 'expire' || d.action === 'release' ? ('lifted' as const) : ACTION_KIND[d.action] ?? ('normal' as const) })),
      ...this.notifications
        .filter(({ n }) => n.account_id === id)
        .map(({ n }) => ({ at: this.txById.get(n.event_id)?.outcome.evidence.occurred_at ?? this.simNow ?? '', label: `Notification simulée : ${n.message}`, kind: 'notification' as const })),
    ].sort((x, y) => (x.at < y.at ? 1 : -1));
    const exp = this.latestExposure.get(id);
    return {
      ...a,
      recentTransactions: this.txs.filter((t) => t.outcome.evidence.account_id === id).slice(-15).reverse().map((t) => this.toTransaction(t)),
      interventions,
      exposure: exp && exp.status !== 'unaffected' ? this.toExposure(exp) : null,
    };
  }

  listAnomalies(): Anomaly[] {
    return [...this.detectionOrder].reverse().map((id) => {
      const d = this.detections.get(id)!;
      return {
        id: d.event_id,
        transactionId: d.event_id,
        accountId: d.account_id,
        detectedAt: d.occurred_at,
        score: d.score,
        riskLevel: this.txRisk(d.event_id, d.score),
        signals: d.factors.map((f) => f.feature),
        campaignId: this.campaignOfEvent(d.event_id),
      };
    });
  }

  listCampaigns(): Campaign[] {
    return [...this.campaigns.values()].reverse().map((c) => this.toCampaign(c));
  }

  getCampaign(id: string): Campaign | null {
    const c = this.campaigns.get(id);
    return c ? this.toCampaign(c) : null;
  }

  getGraph(campaignId: string): GraphData | null {
    const entry = this.snapshots.get(campaignId);
    if (!entry?.snap.graph) return null;
    const { snap, seq } = entry;
    const g = snap.graph!;
    const protectedAccounts = new Set(this.buildProtections().filter((p) => p.status === 'active').map((p) => p.accountId));
    const levels = new Map(snap.exposures.map((x) => [x.account_id, x] as const));
    const nodes: GraphNode[] = g.nodes.map((n) => {
      const raw = stripPrefix(n.id);
      let riskLevel: RiskLevel | null = null;
      let exposureStatus: GraphNode['exposureStatus'] = null;
      if (n.type === 'account') {
        const x = levels.get(raw);
        exposureStatus = x?.status ?? null;
        riskLevel = x ? (x.status === 'incident' ? maxLevel(x.level, 'high') : x.level) : null;
      } else if (n.type === 'transaction') {
        const rec = this.txById.get(raw);
        riskLevel = rec ? this.txRisk(raw, rec.outcome.evidence.score) : null;
      }
      return {
        id: n.id,
        kind: NODE_KIND[n.type] ?? 'signal',
        label: n.type === 'campaign' ? shortId(raw) : raw,
        riskLevel,
        protected: n.type === 'account' && protectedAccounts.has(raw),
        addedSeq: seq,
        exposureStatus,
      };
    });
    const relations: GraphRelation[] = g.relations.map((r) => ({
      id: r.id,
      source: r.source,
      target: r.destination,
      kind: RELATION_KIND[r.type] ?? 'part_of',
      observedAt: r.observed_at,
      addedSeq: seq,
    }));
    return { campaignId, nodes, relations };
  }

  listExposures(): ExposureAssessment[] {
    return [...this.latestExposure.values()].filter((x) => x.status === 'exposed').sort((a, b) => b.index - a.index).map((x) => this.toExposure(x));
  }

  listProtections(): Protection[] {
    return this.buildProtections().reverse();
  }

  getAgentState(runStatus: string | null): AgentState {
    const protections = this.buildProtections();
    const last = this.activity[this.activity.length - 1];
    const running = runStatus === 'running';
    const cid = this.currentCampaignId();
    const active = protections.filter((p) => p.status === 'active');
    return {
      status: this.failed ? 'offline' : this.degraded && running ? 'degraded' : running ? 'active' : 'idle',
      phase: running ? last?.phase ?? 'observe' : 'idle',
      mode: 'auto',
      modelAvailable: this.engine() === 'model',
      engine: this.engine(),
      currentCampaignId: cid,
      objective: cid
        ? running
          ? 'Évaluer la campagne en cours et proposer des protections temporaires proportionnées.'
          : 'Rejeu terminé : consulter le rapport et les résultats des interventions.'
        : running
          ? 'Observer le flux transactionnel et qualifier les anomalies.'
          : 'En attente du démarrage d’un rejeu JARVIS.',
      evidenceConsulted: cid ? this.campaigns.get(cid)?.evidence_ids ?? [] : [],
      toolsUsed: [...this.tools.entries()].map(([name, calls]) => ({ name, calls })),
      decisions: this.allDecisions().reverse(),
      outcomes: this.outcomes.map(({ outcome }) => this.toActionOutcome(outcome)).reverse(),
      nextReassessmentAt: active.length ? active.map((p) => p.expiresAt).sort()[0] : null,
    };
  }

  listAgentActivity(limit = 300): AgentActivity[] {
    return this.activity.slice(-limit).reverse();
  }

  listAlerts(): SocAlert[] {
    return [...this.campaigns.values()].reverse().map((c) => {
      const evidence = c.evidence_ids.map((x) => this.detections.get(x)).filter(Boolean) as BDetection[];
      const beneficiaries = [...new Set(evidence.map((x) => x.beneficiary_id))];
      const plan = this.plans.get(c.campaign_id);
      return {
        id: c.campaign_id,
        at: c.confirmed_at,
        severity: c.confidence_index >= 0.8 ? 'critical' : 'high',
        campaignId: c.campaign_id,
        title: 'Campagne coordonnée suspectée',
        summary: `${evidence.length} opérations anormales de ${new Set(evidence.map((x) => x.account_id)).size} comptes vers ${beneficiaries.join(', ')} ; confiance opérationnelle ${pct(c.confidence_index)}.`,
        evidence: c.evidence_ids,
        measures: plan ? plan.proposals.map((x) => `${ACTION_LABEL.challenge} proposée — ${x.account_id} (niveau ${LEVEL_LABEL[x.level]})`) : [],
        acknowledged: this.acknowledged.has(c.campaign_id),
      };
    });
  }

  /** Le backend n'a pas d'accusé de réception : il est conservé dans le navigateur pour la session. */
  acknowledge(id: string) {
    this.acknowledged.add(id);
  }

  listNotifications(): ClientNotification[] {
    return [...this.notifications].reverse().map(({ n, seq }) => ({
      id: `notif-${seq}`,
      at: this.txById.get(n.event_id)?.outcome.evidence.occurred_at ?? this.simNow ?? new Date().toISOString(),
      recipientId: n.account_id,
      reason: n.reason,
      channel: null,
      content: n.message,
      status: 'sent_simulated',
    }));
  }

  listReports(): IncidentReport[] {
    return [...this.reports.keys()].reverse().map((id) => this.getReport(id)!);
  }

  getReport(id: string): IncidentReport | null {
    const r = this.reports.get(id);
    if (!r) return null;
    const c = this.campaigns.get(id);
    const plan = r.facts.plan;
    const denied = r.facts.decisions.filter((d) => d.status === 'denied').length;
    const blocked = r.facts.outcomes.filter((o) => o.result !== 'completed');
    const atRisk = r.facts.chronology.reduce((s, x) => s + x.amount_minor, 0);
    const protectedCount = plan.accounts_protected?.length ?? 0;
    return {
      id,
      generatedAt: this.simNow ?? c?.confirmed_at ?? new Date().toISOString(),
      campaignId: id,
      title: `Rapport d'incident — campagne ${shortId(id)}`,
      executiveSummary:
        `${c ? `Campagne confirmée avec une confiance opérationnelle de ${pct(c.confidence_index)}. ` : ''}` +
        `${r.facts.accounts.length} compte(s) concerné(s), ${protectedCount} protégé(s) préventivement` +
        `${denied ? `, ${denied} suspension(s) refusée(s) faute de validation SOC` : ''}. ` +
        `${blocked.length} opération(s) bloquée(s) par les protections.`,
      description: [...r.hypotheses, ...r.risks.map((x) => `Risque : ${x}`)].join(' '),
      timeline: c ? this.campaignTimeline(c) : [],
      affectedAccountIds: r.facts.accounts,
      exposedAccountIds: this.exposedIds(r.campaign_id),
      evidence: this.campaignSignals(id),
      amounts: { atRisk: sim(atRisk), prevented: sim(blocked.reduce((s, o) => s + o.evidence.amount_minor, 0)) },
      decisions: [...r.facts.decisions.map((d) => this.toDecision(d)), ...r.facts.approvals.map((a) => this.approvalDecision(a))],
      outcomes: r.facts.outcomes.map((o) => this.toActionOutcome(o)),
      recommendations: r.recommendations,
      incidentStatus: this.campaignStatus(id),
    };
  }

  /** Met à jour une demande SOC après arbitrage (réponse de POST …/approve|refuse). */
  upsertApproval(a: BApproval): Decision {
    this.approvals.set(a.id, a);
    return this.approvalDecision(a);
  }

  pendingApprovals(): BApproval[] {
    return [...this.approvals.values()].filter((a) => a.state === 'pending');
  }

  /** Durée écoulée (horloge murale) depuis le premier événement reçu, en secondes. */
  elapsedSeconds(): number {
    if (!this.startedWall || !this.endedWall) return 0;
    return Math.round(((this.complete ? this.endedWall : Date.now()) - this.startedWall) / 1000);
  }
}

function txStatus(action: BOutcome['action'], result: BOutcome['result'], verification: BOutcome['verification']): TransactionStatus {
  if (result === 'suspended') return 'held';
  if (result === 'challenge_failed') return 'step_up_failed';
  if (action === 'challenge') return verification === 'passed' ? 'step_up_passed' : 'step_up_required';
  if (action === 'monitor') return 'under_review';
  return 'approved';
}

function outcomeLabel(o: BOutcome): string {
  const result = o.result === 'completed' ? 'opération exécutée' : o.result === 'challenge_failed' ? 'authentification échouée, opération bloquée' : 'opération suspendue';
  const verif = o.verification === 'passed' ? ', vérification réussie' : o.verification === 'failed' ? ', vérification échouée' : '';
  return `${result}${verif}`;
}

function maxIso(a: string | null, b: string): string {
  return !a || b > a ? b : a;
}

function minIso(a: string | null, b: string): string {
  return !a || b < a ? b : a;
}
