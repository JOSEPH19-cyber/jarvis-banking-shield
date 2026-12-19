/**
 * Moteur de simulation MOCK — remplace le backend FastAPI en mode "mock".
 *
 * Il joue le rôle du backend : il génère l'environnement bancaire synthétique
 * (1 000 comptes par défaut), le flux de transactions, et applique un script
 * de scénario qui produit anomalies, campagnes, expositions, décisions,
 * protections, alertes et rapports. Le frontend n'effectue AUCUN calcul de
 * risque : il lit ces résultats via la couche de services, comme il le fera
 * avec le vrai backend.
 *
 * Toutes les données produites ici sont SIMULÉES et ne doivent jamais être
 * présentées comme des résultats réels de JARVIS.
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
  Channel,
  ClientNotification,
  ControlAction,
  CreateScenarioInput,
  DashboardSummary,
  Decision,
  EnvironmentMetrics,
  EvaluationMetrics,
  ExposureAssessment,
  GraphData,
  GraphNode,
  GraphRelation,
  IncidentReport,
  Intervention,
  OperatingMode,
  Page,
  ProfileSnapshot,
  Protection,
  ProtectionKind,
  RiskLevel,
  ScenarioType,
  SecurityPolicy,
  SeriesPoint,
  SimulationState,
  SocAlert,
  StreamEvent,
  StreamEventType,
  SystemStatus,
  Transaction,
  TransactionDetail,
  TransactionQuery,
  TransactionStatus,
} from '@/types';
import { createRng, type Rng } from '@/utils/rng';
import { channelLabel, protectionLabel } from '@/utils/labels';
import { formatMoney } from '@/utils/format';

interface InternalTx extends Transaction {
  channel: Channel;
  /** Vérité terrain connue du simulateur uniquement (sert aux métriques d'évaluation). */
  fraud: boolean;
  evidenceIds: string[];
  decisionId: string | null;
}

/** Le simulateur local connaît toujours le profil complet et le canal. */
interface InternalAccount extends Account {
  profile: ProfileSnapshot;
  interventions: Intervention[];
}

const TOTAL_TICKS: Record<ScenarioType, number> = {
  coordinated_fraud: 110,
  benign_similarity: 80,
  protection_expiry: 115,
  ai_unavailable: 110,
};


const REGIONS = ['Kinshasa', 'Lubumbashi', 'Goma', 'Matadi', 'Kisangani', 'Mbuji-Mayi', 'Bukavu'];
const CHANNELS: Channel[] = ['mobile', 'web', 'atm', 'agency', 'mobile_money', 'pos'];

const BASE_POLICIES: SecurityPolicy[] = [
  {
    id: 'POL-01',
    name: 'Fonctionnement normal',
    description: 'Aucune mesure : le compte fonctionne normalement.',
    riskLevel: 'low',
    measure: 'normal',
    allowed: true,
    requiresHuman: false,
    maxDurationMin: null,
  },
  {
    id: 'POL-02',
    name: 'Surveillance renforcée',
    description: 'Analyse accrue des opérations, sans impact pour le client.',
    riskLevel: 'moderate',
    measure: 'enhanced_monitoring',
    allowed: true,
    requiresHuman: false,
    maxDurationMin: 120,
  },
  {
    id: 'POL-03',
    name: 'Authentification supplémentaire',
    description: 'Les opérations sensibles exigent une authentification renforcée.',
    riskLevel: 'high',
    measure: 'step_up_auth',
    allowed: true,
    requiresHuman: false,
    maxDurationMin: 60,
  },
  {
    id: 'POL-04',
    name: 'Suspension ciblée de transaction',
    description:
      "Suspension d'une transaction précise si score d'anomalie ≥ 0,85 et confiance de campagne ≥ 0,75.",
    riskLevel: 'critical',
    measure: 'transaction_hold',
    allowed: true,
    requiresHuman: false,
    maxDurationMin: 30,
  },
  {
    id: 'POL-05',
    name: 'Suspension complète de compte',
    description: "Mesure disproportionnée : interdite à l'agent, réservée à une décision humaine hors prototype.",
    riskLevel: 'critical',
    measure: 'account_suspension',
    allowed: false,
    requiresHuman: true,
    maxDurationMin: null,
  },
];

export interface MockConfig {
  latency: boolean;
  errorRate: number;
  networkDrops: boolean;
}

type Listener = { onEvent: (e: StreamEvent) => void; onDrop: () => void };

const pad = (n: number, w: number) => String(n).padStart(w, '0');

class MockBackend {
  config: MockConfig = { latency: true, errorRate: 0, networkDrops: false };

  private rng: Rng = createRng(1);
  private sim: SimulationState = {
    scenarioId: null,
    scenarioType: null,
    status: 'idle',
    speed: 1,
    tick: 0,
    totalTicks: 0,
    lastSeq: 0,
    stageIndex: 0,
    accountsCount: 0,
    txPerTick: 6,
    seed: 2026,
  };
  private input: CreateScenarioInput | null = null;
  private startTime = Date.now();
  private timer: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<Listener>();
  private scenarioCounter = 0;

  private accounts = new Map<string, InternalAccount>();
  private accountIds: string[] = [];
  private txs: InternalTx[] = [];
  private txById = new Map<string, InternalTx>();
  private anomalies: Anomaly[] = [];
  private campaigns = new Map<string, Campaign>();
  private graphs = new Map<string, GraphData>();
  private evidence = new Map<string, CampaignEvidence>();
  private exposures = new Map<string, ExposureAssessment>();
  private protections: Protection[] = [];
  private decisions: Decision[] = [];
  private outcomes: ActionOutcome[] = [];
  private activity: AgentActivity[] = [];
  private alerts: SocAlert[] = [];
  private notifications: ClientNotification[] = [];
  private reports = new Map<string, IncidentReport>();
  private events: StreamEvent[] = [];
  private series: SeriesPoint[] = [];
  private bucket = { volume: 0, anomalies: 0 };
  private agent: AgentState = this.initialAgent();
  private mode: OperatingMode = 'auto';
  private modelAvailable = true;
  private toolCalls = new Map<string, number>();
  private counters = this.initialCounters();
  private plan: ScenarioPlan | null = null;
  private idCounters = { tx: 0, an: 0, dec: 0, pro: 0, act: 0, al: 0, no: 0, out: 0 };

  // ------------------------------------------------------------------ Lifecycle

  createScenario(input: CreateScenarioInput): SimulationState {
    this.stopTimer();
    this.scenarioCounter += 1;
    this.input = input;
    this.resetState(input);
    this.sim.scenarioId = `SCN-${pad(this.scenarioCounter, 3)}`;
    this.emit('simulation', { status: 'idle' });
    return this.getSimulation();
  }

  control(action: ControlAction): SimulationState {
    if (!this.input) throw new Error('Aucun scénario créé.');
    switch (action.action) {
      case 'start':
        if (this.sim.status === 'finished') this.resetState(this.input);
        this.sim.status = 'running';
        if (this.sim.tick === 0) this.log('observe', 'system', 'Surveillance du flux transactionnel démarrée.');
        this.startTimer();
        break;
      case 'pause':
        if (this.sim.status === 'running') {
          this.sim.status = 'paused';
          this.stopTimer();
        }
        break;
      case 'resume':
        if (this.sim.status === 'paused') {
          this.sim.status = 'running';
          this.startTimer();
        }
        break;
      case 'reset':
        this.stopTimer();
        this.resetState(this.input);
        break;
      case 'speed':
        this.sim.speed = action.speed;
        if (this.sim.status === 'running') this.startTimer();
        break;
    }
    this.emit('simulation', { status: this.sim.status });
    return this.getSimulation();
  }

  setMode(mode: OperatingMode) {
    this.mode = mode;
    this.agent.mode = mode;
    this.log(this.agent.phase === 'idle' ? 'observe' : this.agent.phase, 'system',
      mode === 'manual'
        ? 'Mode manuel activé : toute mesure au-delà de la surveillance exige une validation humaine.'
        : 'Mode automatique activé : les mesures autorisées par la politique sont appliquées.');
    this.emit('agent', {});
  }

  /** Validation ou refus humain d'une décision en attente (responsable de sécurité). */
  resolveDecision(decisionId: string, approve: boolean): Decision {
    const d = this.decisions.find((x) => x.id === decisionId);
    if (!d) throw new Error('Décision introuvable.');
    if (d.status !== 'pending_human') throw new Error("Cette décision n'attend pas de validation.");
    d.decidedBy = 'human';
    if (approve) {
      d.status = 'authorized';
      this.log('act', 'policy', `Décision ${d.id} validée par le responsable de sécurité.`, d.campaignId);
      this.executeDecision(d);
    } else {
      d.status = 'refused';
      this.log('act', 'policy', `Décision ${d.id} refusée par le responsable de sécurité.`, d.campaignId);
    }
    this.emit('decision', { id: d.id });
    return d;
  }

  acknowledgeAlert(id: string) {
    const a = this.alerts.find((x) => x.id === id);
    if (a) {
      a.acknowledged = true;
      this.emit('alert', { id });
    }
  }

  subscribe(after: number, onEvent: (e: StreamEvent) => void, onDrop: () => void): () => void {
    const listener: Listener = { onEvent, onDrop };
    // Rejoue les événements manqués (équivalent du paramètre ?after=)
    const backlog = this.events.filter((e) => e.seq > after);
    queueMicrotask(() => backlog.forEach((e) => listener.onEvent(e)));
    this.listeners.add(listener);
    // Coupures réseau simulées (activables à chaud depuis le centre de démonstration)
    const dropTimer = setInterval(() => {
      if (this.config.networkDrops && Math.random() < 0.2 && this.listeners.delete(listener)) {
        clearInterval(dropTimer);
        listener.onDrop();
      }
    }, 3000);
    return () => {
      clearInterval(dropTimer);
      this.listeners.delete(listener);
    };
  }

  // ------------------------------------------------------------------ Reads

  getSimulation(): SimulationState {
    return { ...this.sim, lastSeq: this.counters.seq };
  }

  getDashboard(): DashboardSummary {
    const dist: Record<RiskLevel, number> = { low: 0, moderate: 0, high: 0, critical: 0 };
    this.accounts.forEach((a) => (dist[a.riskLevel] += 1));
    const legitTotal = this.txs.filter((t) => !t.fraud).length;
    const legitOk = this.txs.filter((t) => !t.fraud && (t.status === 'approved' || t.status === 'released')).length;
    return {
      accountsMonitored: this.accounts.size,
      transactionsAnalyzed: this.txs.length,
      anomaliesDetected: this.anomalies.length,
      campaignsSuspected: [...this.campaigns.values()].filter((c) => c.status !== 'closed').length,
      exposedAccounts: this.exposures.size,
      activeProtections: this.protections.filter((p) => p.status === 'active').length,
      heldTransactions: this.txs.filter((t) => t.status === 'held' || t.status === 'step_up_failed').length,
      prevented: { amountMinor: this.counters.preventedMinor, currency: 'USD' },
      legitSuccessRate: legitTotal ? legitOk / legitTotal : null,
      series: [...this.series],
      riskDistribution: dist,
    };
  }

  listTransactions(q: TransactionQuery): Page<Transaction> {
    const search = q.search?.trim().toLowerCase();
    let items = this.txs.slice().reverse() as Transaction[];
    if (search)
      items = items.filter(
        (t) => t.id.toLowerCase().includes(search) || t.accountId.toLowerCase().includes(search) || t.beneficiaryId.toLowerCase().includes(search),
      );
    if (q.accountId) items = items.filter((t) => t.accountId.toLowerCase().includes(q.accountId!.toLowerCase()));
    if (q.risk) items = items.filter((t) => t.riskLevel === q.risk);
    if (q.status) items = items.filter((t) => t.status === q.status);
    if (q.currency) items = items.filter((t) => t.amount.currency === q.currency);
    if (q.minAmountMinor != null) items = items.filter((t) => t.amount.amountMinor >= q.minAmountMinor!);
    if (q.maxAmountMinor != null) items = items.filter((t) => t.amount.amountMinor <= q.maxAmountMinor!);
    return paginate(items.map(stripTx), q.page, q.pageSize);
  }

  getTransaction(id: string): TransactionDetail {
    const tx = this.txById.get(id);
    if (!tx) throw new NotFound(`Transaction ${id} introuvable.`);
    const account = this.accounts.get(tx.accountId)!;
    const p = account.profile;
    const ratio = tx.amount.amountMinor / Math.max(1, convert(p.avgAmount.amountMinor, p.avgAmount.currency, tx.amount.currency));
    const hour = new Date(tx.timestamp).getHours();
    const channelUsual = p.usualChannels.includes(tx.channel);
    const hourUsual = hour >= p.usualHours[0] && hour <= p.usualHours[1];
    const newBenef = tx.beneficiaryId.startsWith('BEN-9') || tx.beneficiaryId.startsWith('BEN-2');
    const deviations: TransactionDetail['deviations'] = [
      {
        label: 'Montant',
        expected: `≈ ${formatMoney(p.avgAmount)}`,
        observed: `${formatMoney(tx.amount)} (× ${ratio.toFixed(1)})`,
        severity: ratio > 4 ? 'high' : ratio > 2 ? 'medium' : 'info',
      },
      {
        label: 'Canal',
        expected: p.usualChannels.map((c) => channelLabel[c]).join(', '),
        observed: channelLabel[tx.channel],
        severity: channelUsual ? 'info' : 'medium',
      },
      {
        label: 'Horaire',
        expected: `${p.usualHours[0]} h – ${p.usualHours[1]} h`,
        observed: `${hour} h`,
        severity: hourUsual ? 'info' : 'low',
      },
      {
        label: 'Bénéficiaire',
        expected: `${p.knownBeneficiaries} bénéficiaires habituels`,
        observed: newBenef ? `${tx.beneficiaryId} (nouveau)` : `${tx.beneficiaryId} (connu)`,
        severity: newBenef ? 'high' : 'info',
      },
    ];
    const factors = [
      { label: 'Écart au montant habituel', weight: Math.min(1, ratio / 8) },
      { label: 'Nouveau bénéficiaire', weight: newBenef ? 0.8 : 0.05 },
      { label: 'Canal inhabituel', weight: channelUsual ? 0.05 : 0.45 },
      { label: 'Signaux partagés avec une campagne', weight: tx.evidenceIds.length ? Math.min(1, 0.3 * tx.evidenceIds.length) : 0 },
    ].sort((a, b) => b.weight - a.weight);
    return {
      ...stripTx(tx),
      profile: p,
      deviations,
      factors,
      evidence: tx.evidenceIds.map((e) => this.evidence.get(e)!).filter(Boolean),
      decision: tx.decisionId ? this.decisions.find((d) => d.id === tx.decisionId) ?? null : null,
    };
  }

  listAccounts(q: AccountQuery): Page<Account> {
    const search = q.search?.trim().toLowerCase();
    const order: Record<RiskLevel, number> = { critical: 0, high: 1, moderate: 2, low: 3 };
    let items = this.accountIds.map((id) => this.accounts.get(id)!) as Account[];
    if (search) items = items.filter((a) => a.id.toLowerCase().includes(search));
    if (q.risk) items = items.filter((a) => a.riskLevel === q.risk);
    if (q.protectedOnly) items = items.filter((a) => a.protection?.status === 'active');
    if (q.exposedOnly) items = items.filter((a) => a.exposureIndex != null);
    items = items.slice().sort((a, b) => order[a.riskLevel] - order[b.riskLevel] || (b.exposureIndex ?? 0) - (a.exposureIndex ?? 0));
    return paginate(items.map(stripAccount), q.page, q.pageSize);
  }

  getAccount(id: string): AccountDetail {
    const a = this.accounts.get(id);
    if (!a) throw new NotFound(`Compte ${id} introuvable.`);
    return {
      ...stripAccount(a),
      recentTransactions: this.txs.filter((t) => t.accountId === id).slice(-15).reverse().map(stripTx),
      interventions: [...a.interventions].reverse(),
      exposure: this.exposures.get(id) ?? null,
    };
  }

  listAnomalies(): Anomaly[] {
    return [...this.anomalies].reverse();
  }

  listCampaigns(): Campaign[] {
    return [...this.campaigns.values()].reverse().map(clone);
  }

  getCampaign(id: string): Campaign {
    const c = this.campaigns.get(id);
    if (!c) throw new NotFound(`Campagne ${id} introuvable.`);
    return clone(c);
  }

  getGraph(campaignId: string): GraphData {
    const g = this.graphs.get(campaignId);
    if (!g) throw new NotFound(`Graphe ${campaignId} introuvable.`);
    // L'état de protection et le risque sont rafraîchis à partir des comptes
    const nodes = g.nodes.map((n) => {
      if (n.kind !== 'account') return { ...n };
      const a = this.accounts.get(n.id);
      return { ...n, riskLevel: a?.riskLevel ?? n.riskLevel, protected: a?.protection?.status === 'active' };
    });
    return { campaignId, nodes, relations: g.relations.map((r) => ({ ...r })) };
  }

  listExposures(): ExposureAssessment[] {
    return [...this.exposures.values()].sort((a, b) => b.exposureIndex - a.exposureIndex);
  }

  listProtections(): Protection[] {
    return [...this.protections].reverse().map(clone);
  }

  getAgentState(): AgentState {
    return {
      ...this.agent,
      mode: this.mode,
      modelAvailable: this.modelAvailable,
      toolsUsed: [...this.toolCalls.entries()].map(([name, calls]) => ({ name, calls })),
      decisions: [...this.decisions].reverse(),
      outcomes: [...this.outcomes].reverse(),
      evidenceConsulted: [...this.agent.evidenceConsulted],
    };
  }

  listAgentActivity(limit = 200): AgentActivity[] {
    return this.activity.slice(-limit).reverse();
  }

  listAlerts(): SocAlert[] {
    return [...this.alerts].reverse().map(clone);
  }

  listNotifications(): ClientNotification[] {
    return [...this.notifications].reverse();
  }

  listReports(): IncidentReport[] {
    return [...this.reports.values()].reverse().map(clone);
  }

  getReport(id: string): IncidentReport {
    const r = this.reports.get(id);
    if (!r) throw new NotFound(`Rapport ${id} introuvable.`);
    return clone(r);
  }

  getMetrics(): EvaluationMetrics {
    const c = this.counters;
    if (this.sim.status !== 'finished' || !this.sim.scenarioType) {
      return { available: false, scenario: this.sim.scenarioType, reactive: null, proactive: null, lossSeries: [] };
    }
    const fraud = this.txs.filter((t) => t.fraud);
    const flagged = this.txs.filter((t) => t.anomalyScore >= 0.5);
    const tp = flagged.filter((t) => t.fraud).length;
    const legit = this.txs.filter((t) => !t.fraud);
    const legitFlagged = flagged.filter((t) => !t.fraud).length;
    const legitBlocked = legit.filter((t) => t.status === 'held' || t.status === 'step_up_failed').length;
    // Défense réactive : seules les transactions déjà signalées sur les comptes touchés sont bloquées après triage manuel
    const incidents = new Set(this.plan?.incidents ?? []);
    const reactivePrevented = fraud
      .filter((t) => incidents.has(t.accountId) && t.status === 'held')
      .reduce((s, t) => s + convert(t.amount.amountMinor, t.amount.currency, 'USD'), 0);
    const detection = c.firstAnomalyTick != null && c.firstFraudTick != null ? Math.max(1, c.firstAnomalyTick - c.firstFraudTick) : 0;
    const reaction = c.shieldTick != null && c.firstFraudTick != null ? c.shieldTick - c.firstFraudTick : 0;
    const proactive: EnvironmentMetrics = {
      detectionTimeSec: detection,
      reactionTimeSec: reaction,
      precision: flagged.length ? tp / flagged.length : 0,
      recall: fraud.length ? tp / fraud.length : 1,
      falsePositiveRate: legit.length ? legitFlagged / legit.length : 0,
      prevented: { amountMinor: c.preventedMinor, currency: 'USD' },
      protectedBeforeIncident: c.protectedBeforeIncident.size,
      legitPenalized: c.legitPenalized.size,
      legitSuccessRate: legit.length ? (legit.length - legitBlocked) / legit.length : 1,
      latencyMs: 38,
    };
    const reactive: EnvironmentMetrics = {
      detectionTimeSec: detection,
      reactionTimeSec: fraud.length ? 15 * 60 : 0,
      precision: proactive.precision,
      recall: proactive.recall,
      falsePositiveRate: proactive.falsePositiveRate,
      prevented: { amountMinor: reactivePrevented, currency: 'USD' },
      protectedBeforeIncident: 0,
      legitPenalized: this.sim.scenarioType === 'benign_similarity' ? 12 : c.legitPenalized.size + 9,
      legitSuccessRate: Math.max(0, proactive.legitSuccessRate - (this.sim.scenarioType === 'benign_similarity' ? 0.021 : 0.012)),
      latencyMs: 0,
    };
    let cumA = 0;
    let cumB = 0;
    const lossSeries = Array.from({ length: c.lossByTick.length }, (_, t) => {
      const l = c.lossByTick[t] ?? { attempted: 0, lost: 0 };
      cumA += l.attempted;
      cumB += l.lost;
      return { t, reactive: cumA / 100, proactive: cumB / 100 };
    });
    return { available: true, scenario: this.sim.scenarioType, reactive, proactive, lossSeries };
  }

  getSystemStatus(): SystemStatus {
    const degraded = !this.modelAvailable;
    return {
      agent: { status: this.agent.status, phase: this.agent.phase },
      mode: this.mode,
      model: { name: 'Modèle de langage JARVIS (simulé)', available: this.modelAvailable, latencyMs: this.modelAvailable ? 640 : null },
      services: [
        { id: 'core', name: 'Core banking (simulé)', status: 'operational', latencyMs: 24 },
        { id: 'payments', name: 'Paiements et virements', status: 'operational', latencyMs: 31 },
        { id: 'mobile', name: 'Banque mobile', status: 'operational', latencyMs: 46 },
        { id: 'detector', name: "Détecteur d'anomalies", status: 'operational', latencyMs: 12 },
        { id: 'policy', name: 'Moteur de politiques', status: 'operational', latencyMs: 6 },
        { id: 'llm', name: 'Agent IA (LLM)', status: degraded ? 'down' : 'operational', latencyMs: degraded ? null : 640 },
      ],
      policies: this.currentPolicies(),
      backend: { baseUrl: 'mock://navigateur', reachable: true, version: 'mock-0.1.0' },
    };
  }

  // ------------------------------------------------------------------ Internals

  private initialAgent(): AgentState {
    return {
      status: 'idle',
      phase: 'idle',
      mode: 'auto',
      modelAvailable: true,
      currentCampaignId: null,
      objective: 'En attente du démarrage de la simulation.',
      evidenceConsulted: [],
      toolsUsed: [],
      decisions: [],
      outcomes: [],
      nextReassessmentAt: null,
    };
  }

  private initialCounters() {
    return {
      seq: 0,
      preventedMinor: 0,
      firstFraudTick: null as number | null,
      firstAnomalyTick: null as number | null,
      shieldTick: null as number | null,
      protectedBeforeIncident: new Set<string>(),
      legitPenalized: new Set<string>(),
      lossByTick: [] as { attempted: number; lost: number }[],
    };
  }

  private resetState(input: CreateScenarioInput) {
    this.rng = createRng(input.seed);
    this.startTime = Date.now();
    this.accounts.clear();
    this.accountIds = [];
    this.txs = [];
    this.txById.clear();
    this.anomalies = [];
    this.campaigns.clear();
    this.graphs.clear();
    this.evidence.clear();
    this.exposures.clear();
    this.protections = [];
    this.decisions = [];
    this.outcomes = [];
    this.activity = [];
    this.alerts = [];
    this.notifications = [];
    this.reports.clear();
    this.series = [];
    this.bucket = { volume: 0, anomalies: 0 };
    this.agent = this.initialAgent();
    this.modelAvailable = true;
    this.toolCalls.clear();
    const seq = this.counters.seq; // la séquence reste monotone entre rejeux
    this.counters = this.initialCounters();
    this.counters.seq = seq;
    this.idCounters = { tx: 0, an: 0, dec: 0, pro: 0, act: 0, al: 0, no: 0, out: 0 };
    this.sim = {
      ...this.sim,
      scenarioType: input.type,
      status: 'idle',
      tick: 0,
      totalTicks: TOTAL_TICKS[input.type],
      stageIndex: 0,
      accountsCount: input.accounts,
      txPerTick: input.txPerTick,
      seed: input.seed,
    };
    this.generateAccounts(input.accounts);
    this.plan = buildPlan(this.rng, this.accountIds, input.type);
  }

  private generateAccounts(n: number) {
    for (let i = 1; i <= n; i++) {
      const id = `ACC-${pad(i, 5)}`;
      const r = this.rng.next();
      const segment: ProfileSnapshot['segment'] = r < 0.8 ? 'particulier' : r < 0.95 ? 'pme' : 'entreprise';
      const currency = this.rng.chance(0.75) ? 'USD' : 'CDF';
      const baseUsd = segment === 'particulier' ? this.rng.int(25, 420) : segment === 'pme' ? this.rng.int(600, 4800) : this.rng.int(3000, 18000);
      const avgMinor = convert(baseUsd * 100, 'USD', currency);
      const channels = Array.from(new Set([this.rng.pick(CHANNELS), this.rng.pick(['mobile', 'mobile_money', 'agency'] as Channel[])]));
      const start = this.rng.int(6, 10);
      const acc: InternalAccount = {
        id,
        profile: {
          avgAmount: { amountMinor: avgMinor, currency },
          usualChannels: channels,
          usualHours: [start, start + this.rng.int(8, 12)],
          monthlyTxCount: this.rng.int(6, segment === 'particulier' ? 40 : 160),
          knownBeneficiaries: this.rng.int(2, 25),
          homeRegion: this.rng.pick(REGIONS),
          segment,
        },
        riskLevel: 'low',
        anomalyCount: 0,
        campaignIds: [],
        exposureIndex: null,
        protection: null,
        interventions: [],
      };
      this.accounts.set(id, acc);
      this.accountIds.push(id);
    }
  }

  private startTimer() {
    this.stopTimer();
    this.timer = setInterval(() => this.tick(), 1000 / this.sim.speed);
  }

  private stopTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private now(): string {
    return new Date(this.startTime + this.sim.tick * 1000).toISOString();
  }

  private at(offsetSec: number): string {
    return new Date(this.startTime + (this.sim.tick + offsetSec) * 1000).toISOString();
  }

  private emit(type: StreamEventType, payload?: unknown) {
    this.counters.seq += 1;
    const e: StreamEvent = { seq: this.counters.seq, type, at: new Date().toISOString(), payload };
    this.events.push(e);
    if (this.events.length > 6000) this.events.splice(0, 1000);
    this.listeners.forEach((l) => l.onEvent(e));
  }

  private tick() {
    if (this.sim.status !== 'running' || !this.plan) return;
    this.sim.tick += 1;
    this.counters.lossByTick[this.sim.tick] = { attempted: 0, lost: 0 };
    const n = Math.max(1, Math.round(this.sim.txPerTick * (0.7 + this.rng.next() * 0.6)));
    for (let i = 0; i < n; i++) this.normalTransaction();
    this.runScript(this.sim.tick);
    this.expireProtections();
    if (this.sim.tick % 5 === 0) this.pushSeries();
    if (this.sim.tick % 9 === 0 && this.agent.phase === 'observe') {
      this.log('observe', 'tool', `Flux nominal : ${this.txs.length} transactions analysées depuis le démarrage.`, null, 'Analyseur de flux');
    }
    if (this.sim.tick >= this.sim.totalTicks) this.finish();
  }

  private finish() {
    this.stopTimer();
    this.sim.status = 'finished';
    this.pushSeries();
    this.log(this.agent.phase === 'idle' ? 'observe' : this.agent.phase, 'system', 'Fin du scénario : métriques d’évaluation disponibles.');
    this.emit('simulation', { status: 'finished' });
    this.emit('end');
  }

  private pushSeries() {
    this.series.push({
      t: this.now(),
      volume: this.bucket.volume,
      anomalies: this.bucket.anomalies,
      protections: this.protections.filter((p) => p.status === 'active').length,
    });
    if (this.series.length > 60) this.series.shift();
    this.bucket = { volume: 0, anomalies: 0 };
  }

  private nextId(kind: keyof MockBackend['idCounters'], prefix: string, width = 5) {
    this.idCounters[kind] += 1;
    return `${prefix}-${pad(this.idCounters[kind], width)}`;
  }

  private addTx(partial: Omit<InternalTx, 'id' | 'seq' | 'timestamp' | 'evidenceIds' | 'decisionId'> & { evidenceIds?: string[] }): InternalTx {
    const tx: InternalTx = {
      id: this.nextId('tx', 'TX', 6),
      seq: this.counters.seq + 1,
      timestamp: this.at(this.rng.next()),
      evidenceIds: [],
      decisionId: null,
      ...partial,
    };
    this.txs.push(tx);
    this.txById.set(tx.id, tx);
    this.bucket.volume += 1;
    this.emit('transaction', stripTx(tx));
    return tx;
  }

  private normalTransaction() {
    const acc = this.accounts.get(this.rng.pick(this.accountIds))!;
    const p = acc.profile;
    const factor = 0.25 + this.rng.next() * 1.6;
    const benign = this.rng.chance(0.012);
    const amountMinor = Math.round(p.avgAmount.amountMinor * (benign ? 3 + this.rng.next() * 2 : factor));
    const prot = acc.protection?.status === 'active' ? acc.protection.kind : null;
    const score = benign ? 0.5 + this.rng.next() * 0.12 : this.rng.next() * 0.32;
    const tx = this.addTx({
      accountId: acc.id,
      amount: { amountMinor, currency: p.avgAmount.currency },
      channel: this.rng.chance(0.9) ? this.rng.pick(p.usualChannels) : this.rng.pick(CHANNELS),
      beneficiaryId: `BEN-${pad(this.rng.int(10000, 18999), 5)}`,
      anomalyScore: round2(score),
      riskLevel: benign ? 'moderate' : 'low',
      // Un client légitime protégé par authentification renforcée la réussit
      status: 'approved',
      action: prot,
      campaignId: null,
      fraud: false,
    });
    if (prot === 'step_up_auth') this.counters.legitPenalized.add(acc.id);
    if (benign) this.registerAnomaly(tx, ['Montant supérieur au profil habituel']);
  }

  private registerAnomaly(tx: InternalTx, signals: string[], campaignId: string | null = null): Anomaly {
    const acc = this.accounts.get(tx.accountId)!;
    acc.anomalyCount += 1;
    const an: Anomaly = {
      id: this.nextId('an', 'ANM'),
      transactionId: tx.id,
      accountId: tx.accountId,
      detectedAt: this.now(),
      score: tx.anomalyScore,
      riskLevel: tx.riskLevel,
      signals,
      campaignId,
    };
    this.anomalies.push(an);
    this.bucket.anomalies += 1;
    if (this.counters.firstAnomalyTick == null && tx.fraud) this.counters.firstAnomalyTick = this.sim.tick;
    this.emit('anomaly', { id: an.id });
    return an;
  }

  private log(phase: AgentPhase, kind: AgentActivityKind, message: string, campaignId: string | null = null, tool?: string) {
    if (tool) {
      this.toolCalls.set(tool, (this.toolCalls.get(tool) ?? 0) + 1);
    }
    const a: AgentActivity = {
      id: this.nextId('act', 'ACT', 5),
      seq: this.counters.seq + 1,
      at: this.now(),
      phase,
      kind,
      message,
      campaignId,
    };
    this.activity.push(a);
    this.emit('agent', a);
  }

  private setPhase(phase: AgentPhase, objective: string, stage?: number) {
    this.agent.phase = phase;
    this.agent.objective = objective;
    if (this.agent.status === 'idle') this.agent.status = 'active';
    if (stage != null) this.sim.stageIndex = stage;
    this.emit('simulation', { stage: this.sim.stageIndex });
  }

  private consult(...items: string[]) {
    items.forEach((i) => {
      if (!this.agent.evidenceConsulted.includes(i)) this.agent.evidenceConsulted.push(i);
    });
  }

  private currentPolicies(): SecurityPolicy[] {
    const humanStrong = this.mode === 'manual' || !this.modelAvailable;
    return BASE_POLICIES.map((p) =>
      humanStrong && (p.id === 'POL-03' || p.id === 'POL-04') ? { ...p, requiresHuman: true } : { ...p },
    );
  }

  // -------------------------------------------------------- Scenario helpers

  private fraudTransaction(accountId: string, campaignId: string | null, opts: { executed: boolean }) {
    const plan = this.plan!;
    const acc = this.accounts.get(accountId)!;
    const amountMinor = this.rng.int(1650, 1990) * 100;
    const prot = acc.protection?.status === 'active' ? acc.protection.kind : null;
    let status: TransactionStatus = opts.executed ? 'approved' : 'under_review';
    if (prot === 'step_up_auth' || prot === 'transaction_hold') status = prot === 'step_up_auth' ? 'step_up_failed' : 'held';
    const tx = this.addTx({
      accountId,
      amount: { amountMinor, currency: 'USD' },
      channel: 'web',
      beneficiaryId: plan.mule,
      anomalyScore: round2(0.86 + this.rng.next() * 0.11),
      riskLevel: 'critical',
      status,
      action: prot,
      campaignId,
      fraud: true,
      evidenceIds: plan.signalIds.slice(),
    });
    if (this.counters.firstFraudTick == null) this.counters.firstFraudTick = this.sim.tick;
    const l = this.counters.lossByTick[this.sim.tick];
    l.attempted += amountMinor;
    if (status === 'approved') l.lost += amountMinor;
    if (status === 'step_up_failed' || status === 'held') {
      this.counters.preventedMinor += amountMinor;
      if (this.exposures.has(accountId) && !plan.incidents.includes(accountId)) this.counters.protectedBeforeIncident.add(accountId);
    }
    acc.riskLevel = 'critical';
    if (campaignId && !acc.campaignIds.includes(campaignId)) acc.campaignIds.push(campaignId);
    this.registerAnomaly(tx, ['Montant × 6 au-dessus du profil', 'Nouveau bénéficiaire', `Empreinte ${plan.device}`], campaignId);
    return tx;
  }

  private addEvidence(e: Omit<CampaignEvidence, 'id' | 'observedAt'>): CampaignEvidence {
    const ev: CampaignEvidence = { id: `EVD-${pad(this.evidence.size + 1, 3)}`, observedAt: this.now(), ...e };
    this.evidence.set(ev.id, ev);
    return ev;
  }

  private createCampaign(name: string, accountIds: string[], txIds: string[]): Campaign {
    const id = `CMP-${new Date(this.startTime).getFullYear()}-${pad(this.campaigns.size + 1, 3)}`;
    const amountMinor = txIds.reduce((s, t) => {
      const tx = this.txById.get(t)!;
      return s + convert(tx.amount.amountMinor, tx.amount.currency, 'USD');
    }, 0);
    const c: Campaign = {
      id,
      name,
      scenario: this.sim.scenarioType!,
      detectedAt: this.now(),
      status: 'candidate',
      confidence: 0.42,
      accountIds: [...accountIds],
      transactionIds: [...txIds],
      amount: { amountMinor, currency: 'USD' },
      commonSignals: [],
      exposedAccountIds: [],
      protectionIds: [],
      timeline: [{ at: this.now(), label: 'Campagne candidate créée par corrélation', kind: 'correlation' }],
      reportId: null,
    };
    this.campaigns.set(id, c);
    this.graphs.set(id, { campaignId: id, nodes: [], relations: [] });
    this.addNode(id, { id, kind: 'campaign', label: id, riskLevel: 'high', protected: false });
    txIds.forEach((t) => this.attachTx(c, this.txById.get(t)!));
    accountIds.forEach((a) => {
      const acc = this.accounts.get(a)!;
      if (!acc.campaignIds.includes(id)) acc.campaignIds.push(id);
    });
    this.agent.currentCampaignId = id;
    this.emit('campaign', { id });
    return c;
  }

  private addNode(campaignId: string, node: Omit<GraphNode, 'addedSeq'>) {
    const g = this.graphs.get(campaignId)!;
    if (g.nodes.some((n) => n.id === node.id)) return;
    g.nodes.push({ ...node, addedSeq: this.counters.seq + 1 });
    this.emit('graph', { campaignId, nodeId: node.id });
  }

  private addRelation(campaignId: string, source: string, target: string, kind: GraphRelation['kind']) {
    const g = this.graphs.get(campaignId)!;
    const id = `${source}->${target}:${kind}`;
    if (g.relations.some((r) => r.id === id)) return;
    g.relations.push({ id, source, target, kind, observedAt: this.now(), addedSeq: this.counters.seq + 1 });
    this.emit('graph', { campaignId, relationId: id });
  }

  private attachTx(c: Campaign, tx: InternalTx) {
    if (!c.transactionIds.includes(tx.id)) {
      c.transactionIds.push(tx.id);
      c.amount.amountMinor += convert(tx.amount.amountMinor, tx.amount.currency, 'USD');
    }
    if (!c.accountIds.includes(tx.accountId)) c.accountIds.push(tx.accountId);
    tx.campaignId = c.id;
    const acc = this.accounts.get(tx.accountId)!;
    if (!acc.campaignIds.includes(c.id)) acc.campaignIds.push(c.id);
    this.addNode(c.id, { id: tx.accountId, kind: 'account', label: tx.accountId, riskLevel: acc.riskLevel, protected: false });
    this.addNode(c.id, { id: tx.id, kind: 'transaction', label: tx.id, riskLevel: tx.riskLevel, protected: false });
    this.addNode(c.id, { id: tx.beneficiaryId, kind: 'beneficiary', label: tx.beneficiaryId, riskLevel: null, protected: false });
    this.addRelation(c.id, tx.accountId, tx.id, 'initiated');
    this.addRelation(c.id, tx.id, tx.beneficiaryId, 'paid_to');
    this.addRelation(c.id, tx.accountId, c.id, 'part_of');
  }

  private addSignal(c: Campaign, ev: CampaignEvidence) {
    c.commonSignals.push(ev);
    this.addNode(c.id, { id: ev.id, kind: 'signal', label: ev.label, riskLevel: null, protected: false });
    this.addRelation(c.id, ev.id, c.id, 'part_of');
    ev.accountIds.filter((a) => c.accountIds.includes(a)).forEach((a) => this.addRelation(c.id, a, ev.id, 'shares_signal'));
    this.consult(`${ev.id} — ${ev.label}`);
  }

  private setCampaignStatus(c: Campaign, status: CampaignStatus, label: string, confidence?: number) {
    c.status = status;
    if (confidence != null) c.confidence = confidence;
    c.timeline.push({ at: this.now(), label, kind: 'status' });
    this.emit('campaign', { id: c.id });
  }

  private assessExposure(c: Campaign, accountId: string, index: number, reasons: string[], viaSignal: string) {
    const risk: RiskLevel = index >= 85 ? 'critical' : index >= 65 ? 'high' : index >= 40 ? 'moderate' : 'low';
    const ex: ExposureAssessment = {
      accountId,
      campaignId: c.id,
      exposureIndex: index,
      riskLevel: risk,
      reasons,
      relations: [`${viaSignal} → ${c.id}`],
      assessedAt: this.now(),
    };
    this.exposures.set(accountId, ex);
    const acc = this.accounts.get(accountId)!;
    acc.exposureIndex = index;
    acc.riskLevel = risk;
    if (!acc.campaignIds.includes(c.id)) acc.campaignIds.push(c.id);
    if (!c.exposedAccountIds.includes(accountId)) c.exposedAccountIds.push(accountId);
    this.addNode(c.id, { id: accountId, kind: 'account', label: accountId, riskLevel: risk, protected: false });
    this.addRelation(c.id, accountId, viaSignal, 'exposed_via');
    this.emit('exposure', { accountId });
  }

  private propose(
    c: Campaign | null,
    kind: Decision['kind'],
    target: string,
    summary: string,
    justification: string,
    evidenceIds: string[],
  ): Decision {
    const policy =
      kind === 'enhanced_monitoring' ? 'POL-02' : kind === 'step_up_auth' ? 'POL-03' : kind === 'transaction_hold' ? 'POL-04' : kind === 'account_suspension' ? 'POL-05' : 'POL-01';
    const pol = this.currentPolicies().find((p) => p.id === policy)!;
    const d: Decision = {
      id: this.nextId('dec', 'DEC', 4),
      at: this.now(),
      campaignId: c?.id ?? null,
      kind,
      target,
      summary,
      justification,
      evidenceIds,
      policyRule: `${pol.id} — ${pol.name}`,
      status: 'proposed',
      decidedBy: null,
    };
    if (!pol.allowed) {
      d.status = 'refused';
      d.decidedBy = 'policy_engine';
    } else if (pol.requiresHuman) {
      d.status = 'pending_human';
    } else {
      d.status = 'authorized';
      d.decidedBy = 'policy_engine';
    }
    this.decisions.push(d);
    this.emit('decision', { id: d.id });
    return d;
  }

  private executeDecision(d: Decision) {
    const c = d.campaignId ? this.campaigns.get(d.campaignId) ?? null : null;
    if (d.kind === 'transaction_hold') {
      const tx = this.txById.get(d.target);
      if (tx) {
        tx.status = 'held';
        tx.action = 'transaction_hold';
        tx.decisionId = d.id;
        if (tx.fraud) this.counters.preventedMinor += convert(tx.amount.amountMinor, tx.amount.currency, 'USD');
        this.applyProtection(c, tx.accountId, 'transaction_hold', 'critical', d, 30);
        this.emit('transaction', stripTx(tx));
      }
    } else if (d.kind === 'step_up_auth' || d.kind === 'enhanced_monitoring') {
      this.applyProtection(c, d.target, d.kind, d.kind === 'step_up_auth' ? 'high' : 'moderate', d, d.kind === 'step_up_auth' ? 60 : 120);
    }
    d.status = 'executed';
    const out: ActionOutcome = {
      id: this.nextId('out', 'OUT', 4),
      decisionId: d.id,
      at: this.now(),
      result: 'success',
      description: `${d.summary} — appliquée.`,
    };
    this.outcomes.push(out);
    if (this.counters.shieldTick == null) this.counters.shieldTick = this.sim.tick;
    this.emit('decision', { id: d.id });
  }

  private applyProtection(c: Campaign | null, accountId: string, kind: ProtectionKind, risk: RiskLevel, d: Decision, minutes: number) {
    const acc = this.accounts.get(accountId)!;
    const existing = acc.protection?.status === 'active' ? acc.protection : null;
    if (existing) {
      existing.status = 'lifted';
    }
    const p: Protection = {
      id: this.nextId('pro', 'PRT', 4),
      accountId,
      campaignId: c?.id ?? null,
      kind,
      riskLevel: risk,
      status: 'active',
      appliedAt: this.now(),
      expiresAt: this.plan?.expiryAt && this.plan.expiryAt > this.sim.tick ? this.at(this.plan.expiryAt - this.sim.tick) : this.at(minutes * 60),
      decisionId: d.id,
      verifications: [],
    };
    this.protections.push(p);
    acc.protection = p;
    acc.interventions.push({ at: this.now(), label: `${protectionLabel[kind]} (${d.id})`, kind });
    if (c && !c.protectionIds.includes(p.id)) c.protectionIds.push(p.id);
    if (c) this.emit('graph', { campaignId: c.id, nodeId: accountId });
    this.emit('protection', { id: p.id });
  }

  private liftProtection(accountId: string, reason: string, status: Protection['status'] = 'lifted') {
    const acc = this.accounts.get(accountId)!;
    const p = acc.protection;
    if (!p || p.status !== 'active') return;
    p.status = status;
    p.verifications.push({ at: this.now(), outcome: 'no_threat', note: reason });
    acc.interventions.push({ at: this.now(), label: status === 'expired' ? 'Protection expirée' : `Protection levée : ${reason}`, kind: 'lifted' });
    acc.riskLevel = 'low';
    if (acc.exposureIndex != null) acc.exposureIndex = Math.min(acc.exposureIndex, 25);
    const ex = this.exposures.get(accountId);
    if (ex) {
      ex.exposureIndex = Math.min(ex.exposureIndex, 25);
      ex.riskLevel = 'low';
      ex.assessedAt = this.now();
    }
    if (p.campaignId) this.emit('graph', { campaignId: p.campaignId, nodeId: accountId });
    this.emit('protection', { id: p.id });
  }

  private expireProtections() {
    const now = this.startTime + this.sim.tick * 1000;
    this.protections
      .filter((p) => p.status === 'active' && new Date(p.expiresAt).getTime() <= now)
      .forEach((p) => {
        this.liftProtection(p.accountId, 'durée maximale atteinte', 'expired');
        this.log('verify', 'verification', `Protection ${p.id} expirée sur ${p.accountId} : réévaluation effectuée, aucun signal actif.`, p.campaignId);
      });
  }

  private verifyAll(c: Campaign, outcome: 'effective' | 'no_threat' | 'threat_persists', note: string) {
    this.protections
      .filter((p) => p.status === 'active' && p.campaignId === c.id)
      .forEach((p) => p.verifications.push({ at: this.now(), outcome, note }));
    c.timeline.push({ at: this.now(), label: note, kind: 'verification' });
    this.agent.nextReassessmentAt = this.at(12);
    this.emit('protection', { campaignId: c.id });
  }

  private alert(severity: SocAlert['severity'], c: Campaign | null, title: string, summary: string, evidence: string[], measures: string[]) {
    const a: SocAlert = {
      id: this.nextId('al', 'ALT', 4),
      at: this.now(),
      severity,
      campaignId: c?.id ?? null,
      title,
      summary,
      evidence,
      measures,
      acknowledged: false,
    };
    this.alerts.push(a);
    this.emit('alert', { id: a.id });
  }

  private notifyClient(accountId: string, reason: string, content: string) {
    const n: ClientNotification = {
      id: this.nextId('no', 'NTF', 4),
      at: this.now(),
      recipientId: accountId,
      reason,
      channel: this.rng.chance(0.7) ? 'sms' : 'push',
      content,
      status: 'sent_simulated',
    };
    this.notifications.push(n);
    this.accounts.get(accountId)!.interventions.push({ at: this.now(), label: `Notification simulée : ${reason}`, kind: 'notification' });
    this.emit('notification', { id: n.id });
  }

  private buildReport(c: Campaign, recommendations: string[], summary: string): IncidentReport {
    const id = c.reportId ?? `RPT-${c.id.slice(4)}`;
    const atRisk = c.amount.amountMinor;
    const decisions = this.decisions.filter((d) => d.campaignId === c.id);
    const r: IncidentReport = {
      id,
      generatedAt: this.now(),
      campaignId: c.id,
      title: `Rapport d'incident — ${c.name}`,
      executiveSummary: summary,
      description: `Campagne ${c.id} détectée le ${new Date(c.detectedAt).toLocaleString('fr-FR')} : ${c.accountIds.length} comptes concernés, ${c.transactionIds.length} transactions associées, ${c.exposedAccountIds.length} comptes potentiellement exposés. Confiance opérationnelle : ${Math.round(c.confidence * 100)} %.`,
      timeline: [...c.timeline],
      affectedAccountIds: [...c.accountIds],
      exposedAccountIds: [...c.exposedAccountIds],
      evidence: [...c.commonSignals],
      amounts: { atRisk: { amountMinor: atRisk, currency: 'USD' }, prevented: { amountMinor: this.counters.preventedMinor, currency: 'USD' } },
      decisions,
      outcomes: this.outcomes.filter((o) => decisions.some((d) => d.id === o.decisionId)),
      recommendations,
      incidentStatus: c.status,
    };
    this.reports.set(id, r);
    c.reportId = id;
    this.emit('report', { id });
    return r;
  }

  // -------------------------------------------------------------- Scripts

  private runScript(t: number) {
    const type = this.sim.scenarioType!;
    if (type === 'benign_similarity') this.benignScript(t);
    else this.fraudScript(t, type);
  }

  private fraudScript(t: number, type: ScenarioType) {
    const plan = this.plan!;
    const c = this.campaigns.get(plan.campaignId ?? '') ?? null;

    if (t === 1) this.setPhase('observe', 'Surveiller le flux transactionnel et détecter les comportements atypiques.', 0);

    // Étape 2 — apparition de la menace
    const fraudTicks = [16, 19, 22, 25, 28];
    const idx = fraudTicks.indexOf(t);
    if (idx >= 0) {
      if (idx === 0) this.setPhase('observe', 'Qualifier les transactions inhabituelles détectées.', 1);
      const acc = plan.incidents[idx];
      const tx = this.fraudTransaction(acc, c?.id ?? null, { executed: idx < 2 });
      plan.incidentTx.push(tx.id);
      this.log('observe', 'detection', `Transaction inhabituelle détectée sur ${acc} (score ${tx.anomalyScore.toLocaleString('fr-FR')}).`, c?.id ?? null);
      this.log('observe', 'tool', `Profil comportemental consulté : ${acc}.`, c?.id ?? null, 'Profil comportemental');
      this.consult(`Profil ${acc}`, `Transaction ${tx.id}`);
      if (c) this.attachTx(c, tx);
      if (idx === 1) {
        this.alert('high', null, 'Anomalies comportementales multiples', `Deux transactions atypiques vers ${plan.mule} en moins de 5 secondes.`, [tx.id], ['Analyse de corrélation lancée']);
      }
    }

    // Étape 3 — corrélation
    if (t === 24) {
      this.setPhase('understand', 'Comprendre les relations entre les incidents et qualifier une éventuelle campagne.', 2);
      this.log('understand', 'tool', 'Événements suspects corrélés : signaux communs recherchés.', null, 'Corrélateur d’événements');
      const camp = this.createCampaign('Virements coordonnés vers bénéficiaire unique', plan.incidents.slice(0, 3), plan.incidentTx.slice(0, 3));
      plan.campaignId = camp.id;
      const dev = this.addEvidence({ kind: 'device', label: plan.device, description: `Même empreinte d'appareil utilisée sur plusieurs comptes sans lien déclaré.`, accountIds: [...plan.incidents, ...plan.exposedDevice] });
      const ben = this.addEvidence({ kind: 'beneficiary', label: plan.mule, description: 'Bénéficiaire créé récemment, crédité par plusieurs comptes distincts.', accountIds: [...plan.incidents, ...plan.exposedBenef] });
      plan.signalIds.push(dev.id, ben.id);
      this.addSignal(camp, dev);
      this.addSignal(camp, ben);
      this.log('understand', 'correlation', `Campagne candidate identifiée : ${camp.id} (3 comptes, 2 signaux communs).`, camp.id);
    }
    if (t === 31 && c) {
      const ip = this.addEvidence({ kind: 'ip_range', label: plan.ipRange, description: 'Sessions de connexion issues d’une même plage IP atypique.', accountIds: [...plan.incidents, ...plan.exposedIp] });
      const tim = this.addEvidence({ kind: 'timing', label: 'Rafale < 15 s', description: 'Virements émis en rafale à quelques secondes d’intervalle.', accountIds: plan.incidents });
      const amt = this.addEvidence({ kind: 'amount_pattern', label: 'Montants < 2 000 USD', description: 'Montants systématiquement juste sous le seuil de contrôle renforcé.', accountIds: plan.incidents });
      plan.signalIds.push(ip.id, tim.id, amt.id);
      [ip, tim, amt].forEach((e) => this.addSignal(c, e));
      plan.incidentTx.forEach((id) => (this.txById.get(id)!.evidenceIds = plan.signalIds.slice()));
      this.setCampaignStatus(c, 'analyzing', 'Campagne en cours d’analyse : 5 signaux communs', 0.68);
      this.log('understand', 'tool', 'Base des sessions consultée : plage IP commune confirmée.', c.id, 'Journal des sessions');
      this.log('understand', 'correlation', `Confiance opérationnelle portée à 68 % sur ${c.id}.`, c.id);
    }
    if (t === 34 && type === 'ai_unavailable') {
      this.modelAvailable = false;
      this.agent.status = 'degraded';
      this.log('understand', 'system', 'Modèle IA indisponible : bascule sur les règles déterministes. Les mesures fortes exigent une validation humaine.', c?.id ?? null);
      this.alert('high', c, 'Agent IA en mode dégradé', 'Le modèle de langage ne répond plus. JARVIS continue avec le détecteur et le moteur de politiques ; contrôle humain requis.', [], ['Mode dégradé activé']);
      this.emit('agent', {});
    }

    // Étape 4 — anticipation
    if (t === 37 && c) {
      this.setPhase('anticipate', 'Identifier les comptes présentant des liens observables avec la campagne.', 3);
      this.log('anticipate', 'tool', 'Cartographie des risques interrogée : recherche des liens observables.', c.id, 'Cartographie des risques');
    }
    if (t >= 38 && t <= 45 && c) {
      const batch = plan.exposedQueue.splice(0, 2);
      batch.forEach((e) => {
        const via = plan.signalIds[e.via === 'device' ? 0 : e.via === 'benef' ? 1 : 2];
        this.assessExposure(c, e.id, e.index, e.reasons, via);
      });
      if (t === 45) {
        c.confidence = 0.81;
        c.timeline.push({ at: this.now(), label: `${c.exposedAccountIds.length} comptes potentiellement exposés identifiés`, kind: 'exposure' });
        this.log('anticipate', 'correlation', `Analyse des comptes exposés : ${c.exposedAccountIds.length} comptes présentent des liens observables (aucune fraude constatée sur ces comptes).`, c.id);
        this.emit('campaign', { id: c.id });
      }
    }

    // Étape 5 — déploiement du bouclier
    if (t === 47 && c) {
      this.setPhase('act', 'Proposer des mesures proportionnées et les soumettre au moteur de politiques.', 4);
      const props: Decision[] = [];
      plan.incidentTx.forEach((txId) => {
        const tx = this.txById.get(txId)!;
        if (tx.status === 'under_review')
          props.push(this.propose(c, 'transaction_hold', tx.id, `Suspendre la transaction ${tx.id}`, `Score ${tx.anomalyScore.toLocaleString('fr-FR')} ≥ 0,85 et confiance ${Math.round(c.confidence * 100)} % ≥ 75 %.`, tx.evidenceIds));
      });
      c.exposedAccountIds.forEach((a) => {
        const ex = this.exposures.get(a)!;
        if (ex.riskLevel === 'high' || ex.riskLevel === 'critical')
          props.push(this.propose(c, 'step_up_auth', a, `Authentification renforcée sur ${a}`, `Indice d'exposition ${ex.exposureIndex} : ${ex.reasons[0]}.`, [ex.relations[0].split(' ')[0]]));
        else if (ex.riskLevel === 'moderate')
          props.push(this.propose(c, 'enhanced_monitoring', a, `Surveillance renforcée sur ${a}`, `Indice d'exposition ${ex.exposureIndex} : lien indirect avec la campagne.`, [ex.relations[0].split(' ')[0]]));
      });
      props.push(this.propose(c, 'account_suspension', plan.incidents[0], `Suspendre entièrement le compte ${plan.incidents[0]}`, 'Compte source de la première transaction frauduleuse.', plan.signalIds.slice(0, 1)));
      const auth = props.filter((d) => d.status === 'authorized').length;
      const pend = props.filter((d) => d.status === 'pending_human').length;
      this.log('act', 'decision', `Protection préventive proposée : ${props.length} mesures soumises au moteur de politiques.`, c.id);
      this.log('act', 'policy', `${auth} mesures autorisées par la politique, ${pend} en attente de validation humaine, 1 refusée (POL-05 : suspension de compte disproportionnée).`, c.id, 'Moteur de politiques');
    }
    if (t === 49 && c) {
      const toRun = this.decisions.filter((d) => d.campaignId === c.id && d.status === 'authorized');
      toRun.forEach((d) => this.executeDecision(d));
      if (toRun.length) {
        this.setCampaignStatus(c, 'containment', `Bouclier déployé : ${toRun.length} mesures appliquées`);
        c.timeline.push({ at: this.now(), label: 'Protections préventives actives', kind: 'protection' });
        this.log('act', 'action', `Protection déployée : ${toRun.length} mesures actives.`, c.id, 'Predictive Shield');
      } else {
        this.setCampaignStatus(c, 'containment', 'Confinement en attente de validation humaine');
        this.log('act', 'action', 'Aucune mesure forte appliquée automatiquement : en attente du responsable de sécurité.', c.id);
      }
    }

    // Étape 6 — communication
    if (t === 51 && c) {
      this.setPhase('act', 'Informer le SOC, le responsable de sécurité et les clients concernés.', 5);
      this.alert(
        'critical',
        c,
        `Campagne de fraude coordonnée — ${c.id}`,
        `${c.accountIds.length} comptes touchés, ${c.exposedAccountIds.length} comptes exposés protégés préventivement. Montant concerné : ${formatMoney(c.amount)}.`,
        c.commonSignals.map((s) => `${s.id} · ${s.label}`),
        this.decisions.filter((d) => d.campaignId === c.id && d.status === 'executed').slice(0, 5).map((d) => d.summary),
      );
      this.log('act', 'alert', 'Alerte SOC transmise.', c.id, 'Canal d’alerte SOC');
      plan.incidents.forEach((a) => {
        if (this.txs.some((x) => x.accountId === a && x.status === 'held'))
          this.notifyClient(a, 'Transaction suspendue', CLIENT_MESSAGE_HOLD);
      });
      c.exposedAccountIds
        .filter((a) => this.accounts.get(a)?.protection?.kind === 'step_up_auth')
        .slice(0, 6)
        .forEach((a) => this.notifyClient(a, 'Authentification renforcée', CLIENT_MESSAGE_STEPUP));
      c.timeline.push({ at: this.now(), label: 'Alerte SOC et notifications clients (simulées) émises', kind: 'communication' });
      this.buildReport(c, RECOMMENDATIONS_FRAUD, `JARVIS a identifié une campagne coordonnée touchant ${c.accountIds.length} comptes et a protégé préventivement ${c.exposedAccountIds.length} comptes exposés avant tout incident constaté.`);
      this.log('act', 'alert', `Rapport ${c.reportId} transmis au responsable de sécurité.`, c.id, 'Générateur de rapports');
    }

    // Étape 7 — vérification
    if (t === 55 && c) {
      this.setPhase('verify', 'Vérifier l’efficacité des mesures et la continuité des opérations légitimes.', 6);
      this.verifyAll(c, 'effective', 'Vérification : protections actives, aucune nouvelle perte constatée');
      this.log('verify', 'verification', 'Vérification : opérations légitimes des comptes protégés poursuivies normalement.', c.id, 'Contrôle de continuité');
    }
    if ((t === 60 || t === 68 || t === 76) && c) {
      const target = plan.attackTargets.shift();
      if (target) {
        const tx = this.fraudTransaction(target, c.id, { executed: false });
        this.attachTx(c, tx);
        const blocked = tx.status === 'step_up_failed' || tx.status === 'held';
        this.log('verify', 'verification',
          blocked
            ? `Tentative bloquée sur ${target} : authentification renforcée échouée. Compte protégé avant son premier incident.`
            : `Tentative détectée sur ${target} (compte non protégé) : transaction placée en examen.`,
          c.id);
        if (!blocked && tx.status === 'under_review') {
          const d = this.propose(c, 'transaction_hold', tx.id, `Suspendre la transaction ${tx.id}`, 'Nouvelle tentative sur compte exposé, signaux de campagne confirmés.', tx.evidenceIds);
          if (d.status === 'authorized') this.executeDecision(d);
        }
        this.verifyAll(c, 'threat_persists', `Menace persistante : nouvelle tentative sur ${target}`);
      }
    }
    if (type === 'protection_expiry') {
      if (t === 72 && c) {
        this.setCampaignStatus(c, 'monitoring', 'Plus d’activité frauduleuse : passage sous surveillance');
        this.log('verify', 'verification', 'Réévaluation : aucune activité depuis 12 s, les protections arrivent à expiration.', c.id);
      }
      if (t === 86 && c) {
        const target = plan.lateTarget;
        const tx = this.fraudTransaction(target, c.id, { executed: false });
        this.attachTx(c, tx);
        this.log('verify', 'detection', `Nouvelle vague détectée sur ${target} après expiration : adaptation du bouclier.`, c.id);
        this.assessExposure(c, target, 88, ['Nouvelle tentative avec la même empreinte d’appareil'], plan.signalIds[0]);
        const d1 = this.propose(c, 'transaction_hold', tx.id, `Suspendre la transaction ${tx.id}`, 'Réapparition des signaux de campagne.', tx.evidenceIds);
        const d2 = this.propose(c, 'step_up_auth', target, `Authentification renforcée sur ${target}`, 'Réactivation du bouclier après nouvelle tentative.', plan.signalIds.slice(0, 1));
        [d1, d2].filter((d) => d.status === 'authorized').forEach((d) => this.executeDecision(d));
        this.setCampaignStatus(c, 'containment', 'Bouclier réactivé : nouvelle vague contenue');
        this.alert('high', c, 'Réactivation du bouclier', `Nouvelle tentative sur ${target} après expiration des protections. Mesures réappliquées.`, [tx.id], ['Suspension ciblée', 'Authentification renforcée']);
      }
      if (t === 104 && c) {
        this.setCampaignStatus(c, 'monitoring', 'Campagne maîtrisée : surveillance maintenue');
        this.buildReport(c, RECOMMENDATIONS_FRAUD, `Les protections ont été levées à expiration puis réactivées automatiquement lors d'une nouvelle vague : le bouclier s'est adapté sans intervention manuelle.`);
      }
    } else {
      if (t === 86 && c) {
        this.log('verify', 'verification', 'Réévaluation du bouclier : les expositions modérées sans nouveau signal sont levées.', c.id, 'Réévaluation des risques');
        c.exposedAccountIds
          .filter((a) => this.accounts.get(a)?.protection?.kind === 'enhanced_monitoring')
          .forEach((a) => this.liftProtection(a, 'aucun nouveau signal après réévaluation'));
        this.setCampaignStatus(c, 'monitoring', 'Campagne contenue : passage sous surveillance');
      }
      if (t === 100 && c) {
        if (type === 'ai_unavailable') {
          this.modelAvailable = true;
          this.agent.status = 'active';
          this.log('verify', 'system', 'Modèle IA de nouveau disponible : retour au fonctionnement nominal.', c.id);
        }
        this.buildReport(c, RECOMMENDATIONS_FRAUD, `JARVIS a contenu la campagne ${c.id} : ${c.accountIds.length} comptes touchés, ${this.counters.protectedBeforeIncident.size} comptes protégés avant leur premier incident, opérations légitimes poursuivies.`);
        this.log('verify', 'alert', `Rapport final ${c.reportId} mis à jour.`, c.id, 'Générateur de rapports');
      }
    }
  }

  private benignScript(t: number) {
    const plan = this.plan!;
    const c = this.campaigns.get(plan.campaignId ?? '') ?? null;
    if (t === 1) this.setPhase('observe', 'Surveiller le flux transactionnel et détecter les comportements atypiques.', 0);
    if (t >= 14 && t <= 25 && plan.incidents[t - 14]) {
      if (t === 14) this.setPhase('observe', 'Qualifier une série de paiements inhabituels.', 1);
      const acc = plan.incidents[t - 14];
      const accObj = this.accounts.get(acc)!;
      const amountMinor = convert(this.rng.int(380, 450) * 100, 'USD', accObj.profile.avgAmount.currency);
      const tx = this.addTx({
        accountId: acc,
        amount: { amountMinor, currency: accObj.profile.avgAmount.currency },
        channel: 'mobile',
        beneficiaryId: plan.mule,
        anomalyScore: round2(0.55 + this.rng.next() * 0.13),
        riskLevel: 'moderate',
        status: 'under_review',
        action: null,
        campaignId: c?.id ?? null,
        fraud: false,
      });
      plan.incidentTx.push(tx.id);
      accObj.riskLevel = 'moderate';
      this.registerAnomaly(tx, ['Montant supérieur au profil', `Bénéficiaire commun ${plan.mule}`], c?.id ?? null);
      if (t % 3 === 0) this.log('observe', 'detection', `Paiement inhabituel détecté sur ${acc} vers ${plan.mule}.`, c?.id ?? null);
      if (c) this.attachTx(c, tx);
    }
    if (t === 20) {
      this.setPhase('understand', 'Déterminer si les paiements similaires relèvent d’une campagne.', 2);
      const camp = this.createCampaign('Paiements similaires vers un même bénéficiaire', plan.incidents.slice(0, 7), plan.incidentTx.slice(0, 7));
      plan.campaignId = camp.id;
      const ben = this.addEvidence({ kind: 'beneficiary', label: plan.mule, description: 'Bénéficiaire commun à plusieurs comptes.', accountIds: plan.incidents });
      plan.signalIds.push(ben.id);
      this.addSignal(camp, ben);
      this.log('understand', 'correlation', `Campagne candidate ${camp.id} : ${plan.incidents.length} comptes vers un bénéficiaire commun.`, camp.id, 'Corrélateur d’événements');
    }
    if (t === 30 && c) {
      this.log('understand', 'tool', `Registre des commerçants consulté : ${plan.mule} = établissement scolaire référencé.`, c.id, 'Registre des commerçants');
      const merch = this.addEvidence({ kind: 'merchant', label: 'Complexe scolaire référencé', description: 'Le bénéficiaire est un commerçant enregistré depuis 2019.', accountIds: plan.incidents, benign: true });
      const hist = this.addEvidence({ kind: 'timing', label: 'Période de rentrée', description: 'Paiements identiques observés chaque année à la même période.', accountIds: plan.incidents, benign: true });
      [merch, hist].forEach((e) => this.addSignal(c, e));
      this.log('understand', 'tool', 'Journal des sessions consulté : appareils et adresses IP distincts, habituels pour chaque client.', c.id, 'Journal des sessions');
      this.setCampaignStatus(c, 'analyzing', 'Signaux bénins identifiés', 0.24);
    }
    if (t === 36 && c) {
      this.setPhase('anticipate', 'Évaluer la nécessité de mesures préventives.', 3);
      this.log('anticipate', 'correlation', 'Aucun compte exposé : absence de signal de compromission (appareils, sessions, bénéficiaire légitime).', c.id);
    }
    if (t === 40 && c) {
      this.setPhase('act', 'Appliquer la mesure minimale proportionnée.', 4);
      plan.incidentTx.forEach((id) => {
        const tx = this.txById.get(id)!;
        tx.status = 'released';
        tx.riskLevel = 'low';
        this.emit('transaction', stripTx(tx));
      });
      plan.incidents.forEach((a) => (this.accounts.get(a)!.riskLevel = 'low'));
      const d = this.propose(c, 'enhanced_monitoring', plan.incidents[0], `Surveillance renforcée temporaire sur ${plan.incidents[0]}`, 'Montant le plus atypique de la série ; mesure sans impact client.', plan.signalIds);
      if (d.status === 'authorized') this.executeDecision(d);
      this.log('act', 'decision', 'Transactions libérées : aucune suspension, aucune authentification supplémentaire imposée.', c.id);
    }
    if (t === 44 && c) {
      this.setPhase('act', 'Informer le SOC de la conclusion.', 5);
      this.setCampaignStatus(c, 'closed', 'Clôturée : ressemblance bénigne', 0.12);
      this.alert('low', c, `Campagne candidate clôturée — ${c.id}`, 'Paiements similaires expliqués par la rentrée scolaire. Aucune mesure forte appliquée.', c.commonSignals.map((s) => `${s.id} · ${s.label}`), ['Transactions libérées', 'Surveillance renforcée temporaire (1 compte)']);
      this.buildReport(c, RECOMMENDATIONS_BENIGN, 'JARVIS a écarté une fausse campagne : les paiements similaires relèvent d’un usage saisonnier légitime. Aucun client n’a été pénalisé.');
      this.log('act', 'alert', `Rapport ${c.reportId} transmis au responsable de sécurité.`, c.id, 'Générateur de rapports');
    }
    if (t === 50 && c) {
      this.setPhase('verify', 'Vérifier la continuité des opérations légitimes.', 6);
      this.verifyAll(c, 'no_threat', 'Vérification : aucune menace, opérations normales');
      this.log('verify', 'verification', 'Vérification : 100 % des paiements de la série exécutés normalement.', c.id, 'Contrôle de continuité');
    }
    if (t === 65 && c) {
      this.liftProtection(plan.incidents[0], 'aucun signal après réévaluation');
      this.log('verify', 'verification', 'Surveillance temporaire levée après réévaluation.', c.id);
    }
  }
}

// ---------------------------------------------------------------- Plan

interface ExposedEntry {
  id: string;
  index: number;
  via: 'device' | 'benef' | 'ip';
  reasons: string[];
}

interface ScenarioPlan {
  incidents: string[];
  incidentTx: string[];
  exposedDevice: string[];
  exposedBenef: string[];
  exposedIp: string[];
  exposedQueue: ExposedEntry[];
  attackTargets: string[];
  lateTarget: string;
  mule: string;
  device: string;
  ipRange: string;
  signalIds: string[];
  campaignId: string | null;
  expiryAt: number | null;
}

function buildPlan(rng: Rng, ids: string[], type: ScenarioType): ScenarioPlan {
  const pool = [...ids];
  const take = (n: number) => Array.from({ length: n }, () => pool.splice(rng.int(0, pool.length - 1), 1)[0]);
  if (type === 'benign_similarity') {
    return {
      incidents: take(12),
      incidentTx: [],
      exposedDevice: [],
      exposedBenef: [],
      exposedIp: [],
      exposedQueue: [],
      attackTargets: [],
      lateTarget: '',
      mule: 'BEN-20331',
      device: '',
      ipRange: '',
      signalIds: [],
      campaignId: null,
      expiryAt: null,
    };
  }
  const incidents = take(5);
  const exposedDevice = take(6);
  const exposedBenef = take(5);
  const exposedIp = take(5);
  const queue: ExposedEntry[] = [
    ...exposedDevice.map((id, i) => ({ id, via: 'device' as const, index: 92 - i * 4, reasons: ['Connexion récente depuis l’appareil DEV-7F3A9C', 'Même plage IP que les comptes touchés'] })),
    ...exposedBenef.map((id, i) => ({ id, via: 'benef' as const, index: 74 - i * 3, reasons: ['A reçu une demande de virement vers BEN-90417', 'Profil similaire aux comptes touchés'] })),
    ...exposedIp.map((id, i) => ({ id, via: 'ip' as const, index: 55 - i * 3, reasons: ['Session ouverte depuis la plage 41.243.112.0/24'] })),
  ];
  // Ordonne la file pour une apparition progressive mêlant les types de liens
  const exposedQueue = queue.sort((a, b) => b.index - a.index);
  return {
    incidents,
    incidentTx: [],
    exposedDevice,
    exposedBenef,
    exposedIp,
    exposedQueue,
    attackTargets: [exposedDevice[0], exposedBenef[0], exposedDevice[2]],
    lateTarget: exposedDevice[1],
    mule: 'BEN-90417',
    device: 'DEV-7F3A9C',
    ipRange: '41.243.112.0/24',
    signalIds: [],
    campaignId: null,
    expiryAt: type === 'protection_expiry' ? 78 : null,
  };
}

// ---------------------------------------------------------------- Helpers

class NotFound extends Error {
  status = 404;
}

/** Taux de change fixe purement illustratif pour le simulateur. */
const USD_TO_CDF = 2850;
function convert(minor: number, from: string, to: string): number {
  if (from === to) return minor;
  if (from === 'USD' && to === 'CDF') return Math.round(minor * USD_TO_CDF);
  if (from === 'CDF' && to === 'USD') return Math.round(minor / USD_TO_CDF);
  return minor;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function stripTx(tx: InternalTx | Transaction): Transaction {
  const { id, seq, accountId, timestamp, amount, channel, beneficiaryId, anomalyScore, riskLevel, status, action, campaignId } = tx;
  return { id, seq, accountId, timestamp, amount: { ...amount }, channel, beneficiaryId, anomalyScore, riskLevel, status, action, campaignId };
}

function stripAccount(a: InternalAccount | Account): Account {
  const { id, profile, riskLevel, anomalyCount, campaignIds, exposureIndex, protection } = a;
  return { id, profile, riskLevel, anomalyCount, campaignIds: [...campaignIds], exposureIndex, protection: protection ? clone(protection) : null };
}

function paginate<T>(items: T[], page: number, pageSize: number): Page<T> {
  const start = (page - 1) * pageSize;
  return { items: items.slice(start, start + pageSize), total: items.length, page, pageSize };
}

function clone<T>(v: T): T {
  return structuredClone(v);
}

const CLIENT_MESSAGE_HOLD =
  'Une activité inhabituelle a été détectée sur votre compte. Par mesure de sécurité, une opération a été temporairement suspendue. Veuillez contacter le service client via les canaux officiels de votre banque. Ne communiquez jamais votre code PIN ou votre mot de passe.';
const CLIENT_MESSAGE_STEPUP =
  'Par mesure de sécurité, une vérification supplémentaire vous sera demandée lors de vos prochaines opérations sensibles. Ne communiquez jamais votre code PIN ou votre mot de passe.';

const RECOMMENDATIONS_FRAUD = [
  'Révoquer l’empreinte d’appareil DEV-7F3A9C dans le référentiel des appareils de confiance.',
  'Signaler le bénéficiaire BEN-90417 à la cellule de lutte anti-fraude pour investigation.',
  'Maintenir la surveillance renforcée de la plage IP 41.243.112.0/24 pendant 72 h.',
  'Contacter les clients dont une transaction est suspendue via les canaux officiels.',
  'Réévaluer les comptes exposés à l’expiration des protections.',
];
const RECOMMENDATIONS_BENIGN = [
  'Ajouter le bénéficiaire BEN-20331 à la liste des commerçants saisonniers connus.',
  'Intégrer la saisonnalité de la rentrée scolaire au profil de référence du détecteur.',
  'Aucune action client requise.',
];

export const mockBackend = new MockBackend();
export { NotFound };
