/**
 * Modèles de données frontend (contrats provisoires).
 * Les champs et énumérations devront être alignés sur les schémas OpenAPI
 * définitifs du backend FastAPI (http://127.0.0.1:8000/docs).
 * Les montants sont exprimés en unités monétaires mineures (ex. centimes).
 */

export type DataOrigin = 'mock' | 'api';

export type RiskLevel = 'low' | 'moderate' | 'high' | 'critical';

/** Mesures proportionnées du Predictive Shield (section 3 du CDC). */
export type ProtectionKind = 'normal' | 'enhanced_monitoring' | 'step_up_auth' | 'transaction_hold';

/** Canaux : `mobile | web | branch` côté backend ; les autres valeurs ne servent qu'au simulateur local. */
export type Channel = 'mobile' | 'web' | 'branch' | 'atm' | 'agency' | 'mobile_money' | 'pos';

export type TransactionStatus =
  | 'approved'
  | 'under_review'
  | 'step_up_required'
  | 'step_up_passed'
  | 'step_up_failed'
  | 'held'
  | 'released';

export type CampaignStatus = 'candidate' | 'analyzing' | 'containment' | 'monitoring' | 'closed';

export type AgentPhase = 'idle' | 'observe' | 'understand' | 'anticipate' | 'act' | 'verify';

export type AgentStatus = 'idle' | 'active' | 'degraded' | 'offline';

export type DecisionStatus = 'proposed' | 'authorized' | 'refused' | 'pending_human' | 'executed';

export type Severity = 'info' | 'low' | 'medium' | 'high' | 'critical';

export type ConnectionState = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'finished';

export type ScenarioType = 'coordinated_fraud' | 'benign_similarity' | 'protection_expiry' | 'ai_unavailable';

export type SimulationStatus = 'idle' | 'running' | 'paused' | 'finished';

export type OperatingMode = 'auto' | 'manual';

export interface Money {
  amountMinor: number;
  currency: string;
}

export interface ProfileSnapshot {
  avgAmount: Money;
  usualChannels: Channel[];
  usualHours: [number, number];
  monthlyTxCount: number;
  knownBeneficiaries: number;
  homeRegion: string;
  segment: 'particulier' | 'pme' | 'entreprise';
}

export interface Protection {
  id: string;
  accountId: string;
  campaignId: string | null;
  kind: ProtectionKind;
  riskLevel: RiskLevel;
  status: 'active' | 'expired' | 'lifted';
  appliedAt: string;
  expiresAt: string;
  decisionId: string;
  verifications: VerificationResult[];
}

export interface VerificationResult {
  at: string;
  outcome: 'effective' | 'no_threat' | 'threat_persists';
  note: string;
}

export interface Account {
  id: string;
  /** Profil détaillé : absent en mode API (le backend n'expose qu'une référence de profil). */
  profile: ProfileSnapshot | null;
  /** Référence de profil du détecteur (ex. compte:ACC-00001:v1), lorsqu'elle est connue. */
  profileRef?: string | null;
  riskLevel: RiskLevel;
  anomalyCount: number;
  campaignIds: string[];
  exposureIndex: number | null;
  protection: Protection | null;
}

export interface Intervention {
  at: string;
  label: string;
  kind: ProtectionKind | 'notification' | 'lifted';
}

export interface AccountDetail extends Account {
  recentTransactions: Transaction[];
  interventions: Intervention[];
  exposure: ExposureAssessment | null;
}

export interface Transaction {
  id: string;
  seq: number;
  accountId: string;
  timestamp: string;
  amount: Money;
  /** Canal : inconnu (null) pour les opérations non analysées en détail par le backend. */
  channel: Channel | null;
  beneficiaryId: string;
  deviceId?: string | null;
  anomalyScore: number;
  riskLevel: RiskLevel;
  status: TransactionStatus;
  action: ProtectionKind | null;
  campaignId: string | null;
}

export interface Deviation {
  label: string;
  expected: string;
  observed: string;
  severity: Severity;
}

export interface ExplanatoryFactor {
  label: string;
  weight: number;
}

export interface TransactionDetail extends Transaction {
  profile: ProfileSnapshot | null;
  profileRef?: string | null;
  /** Explication textuelle fournie par le détecteur. */
  explanation?: string | null;
  threshold?: number | null;
  deviations: Deviation[];
  factors: ExplanatoryFactor[];
  evidence: CampaignEvidence[];
  decision: Decision | null;
}

export interface Anomaly {
  id: string;
  transactionId: string;
  accountId: string;
  detectedAt: string;
  score: number;
  riskLevel: RiskLevel;
  signals: string[];
  campaignId: string | null;
}

export type EvidenceKind = 'device' | 'ip_range' | 'beneficiary' | 'timing' | 'amount_pattern' | 'merchant';

export interface CampaignEvidence {
  id: string;
  kind: EvidenceKind;
  label: string;
  description: string;
  observedAt: string;
  accountIds: string[];
  benign?: boolean;
}

export interface TimelineEvent {
  at: string;
  label: string;
  kind: 'detection' | 'correlation' | 'exposure' | 'protection' | 'communication' | 'verification' | 'status';
}

export interface Campaign {
  id: string;
  name: string;
  scenario: ScenarioType;
  detectedAt: string;
  status: CampaignStatus;
  confidence: number;
  accountIds: string[];
  transactionIds: string[];
  amount: Money;
  commonSignals: CampaignEvidence[];
  exposedAccountIds: string[];
  protectionIds: string[];
  timeline: TimelineEvent[];
  reportId: string | null;
}

export type GraphNodeKind = 'campaign' | 'account' | 'transaction' | 'beneficiary' | 'signal';

export interface GraphNode {
  id: string;
  kind: GraphNodeKind;
  label: string;
  riskLevel: RiskLevel | null;
  protected: boolean;
  addedSeq: number;
  /** Statut d'exposition d'un compte, lorsqu'il est fourni par le backend. */
  exposureStatus?: 'incident' | 'exposed' | 'unaffected' | null;
}

export type RelationKind = 'initiated' | 'paid_to' | 'shares_signal' | 'part_of' | 'exposed_via';

export interface GraphRelation {
  id: string;
  source: string;
  target: string;
  kind: RelationKind;
  observedAt: string;
  addedSeq: number;
}

export interface GraphData {
  campaignId: string;
  nodes: GraphNode[];
  relations: GraphRelation[];
}

export interface ExposureAssessment {
  accountId: string;
  campaignId: string;
  exposureIndex: number;
  riskLevel: RiskLevel;
  reasons: string[];
  relations: string[];
  assessedAt: string;
}

export interface Decision {
  id: string;
  at: string;
  campaignId: string | null;
  kind: ProtectionKind | 'alert' | 'notify' | 'account_suspension';
  target: string;
  summary: string;
  justification: string;
  evidenceIds: string[];
  policyRule: string;
  status: DecisionStatus;
  decidedBy: 'policy_engine' | 'human' | null;
}

export interface ActionOutcome {
  id: string;
  decisionId: string;
  at: string;
  result: 'success' | 'partial' | 'failure';
  description: string;
}

export type AgentActivityKind =
  | 'detection'
  | 'tool'
  | 'correlation'
  | 'decision'
  | 'policy'
  | 'action'
  | 'alert'
  | 'verification'
  | 'system';

export interface AgentActivity {
  id: string;
  seq: number;
  at: string;
  phase: AgentPhase;
  kind: AgentActivityKind;
  message: string;
  campaignId: string | null;
}

export type DecisionEngine = 'model' | 'deterministic' | 'degraded';

export interface AgentState {
  status: AgentStatus;
  phase: AgentPhase;
  mode: OperatingMode;
  modelAvailable: boolean;
  /** Moteur de décision du rejeu (mode API) : modèle de langage, secours déterministe choisi, ou secours après panne. */
  engine?: DecisionEngine;
  currentCampaignId: string | null;
  objective: string;
  evidenceConsulted: string[];
  toolsUsed: { name: string; calls: number }[];
  decisions: Decision[];
  outcomes: ActionOutcome[];
  nextReassessmentAt: string | null;
}

export interface SocAlert {
  id: string;
  at: string;
  severity: Severity;
  campaignId: string | null;
  title: string;
  summary: string;
  evidence: string[];
  measures: string[];
  acknowledged: boolean;
}

export interface ClientNotification {
  id: string;
  at: string;
  recipientId: string;
  reason: string;
  /** Canal de diffusion : non communiqué par le backend (null). */
  channel: 'sms' | 'email' | 'push' | null;
  content: string;
  status: 'queued' | 'sent_simulated' | 'failed';
}

export interface IncidentReport {
  id: string;
  generatedAt: string;
  campaignId: string;
  title: string;
  executiveSummary: string;
  description: string;
  timeline: TimelineEvent[];
  affectedAccountIds: string[];
  exposedAccountIds: string[];
  evidence: CampaignEvidence[];
  amounts: { atRisk: Money; prevented: Money };
  decisions: Decision[];
  outcomes: ActionOutcome[];
  recommendations: string[];
  incidentStatus: CampaignStatus;
}

export interface EnvironmentMetrics {
  detectionTimeSec: number;
  reactionTimeSec: number;
  precision: number;
  recall: number;
  falsePositiveRate: number;
  prevented: Money;
  protectedBeforeIncident: number;
  legitPenalized: number;
  legitSuccessRate: number;
  latencyMs: number;
}

export interface EvaluationMetrics {
  available: boolean;
  scenario: ScenarioType | null;
  reactive: EnvironmentMetrics | null;
  proactive: EnvironmentMetrics | null;
  lossSeries: { t: number; reactive: number; proactive: number }[];
}

export interface ServiceStatus {
  id: string;
  name: string;
  status: 'operational' | 'degraded' | 'down';
  latencyMs: number | null;
}

export interface SecurityPolicy {
  id: string;
  name: string;
  description: string;
  riskLevel: RiskLevel;
  measure: ProtectionKind | 'account_suspension';
  allowed: boolean;
  requiresHuman: boolean;
  maxDurationMin: number | null;
}

export interface SystemStatus {
  agent: { status: AgentStatus; phase: AgentPhase };
  mode: OperatingMode;
  model: { name: string; available: boolean; latencyMs: number | null; engine?: DecisionEngine };
  services: ServiceStatus[];
  policies: SecurityPolicy[];
  backend: { baseUrl: string; reachable: boolean; version: string | null };
}

export interface SimulationState {
  scenarioId: string | null;
  /** Mode API : mode effectif du rejeu JARVIS. */
  agentMode?: AgentRunMode | null;
  /** Mode API : arrêt demandé, le backend termine son lot en cours (quelques secondes). */
  stopping?: boolean;
  scenarioType: ScenarioType | null;
  status: SimulationStatus;
  speed: number;
  tick: number;
  totalTicks: number;
  lastSeq: number;
  stageIndex: number;
  accountsCount: number;
  txPerTick: number;
  seed: number;
  /** Mode API : une nouvelle graine est tirée à chaque démarrage. */
  randomSeed?: boolean;
}

export interface SeriesPoint {
  t: string;
  volume: number;
  anomalies: number;
  protections: number;
}

export interface DashboardSummary {
  accountsMonitored: number;
  transactionsAnalyzed: number;
  anomaliesDetected: number;
  campaignsSuspected: number;
  exposedAccounts: number;
  activeProtections: number;
  /** Mode API : protections appliquées depuis le début du rejeu (actives, expirées ou levées). */
  appliedProtections?: number;
  heldTransactions: number;
  prevented: Money;
  legitSuccessRate: number | null;
  series: SeriesPoint[];
  riskDistribution: Record<RiskLevel, number>;
}

export type StreamEventType =
  | 'transaction'
  | 'anomaly'
  | 'campaign'
  | 'graph'
  | 'exposure'
  | 'protection'
  | 'decision'
  | 'agent'
  | 'alert'
  | 'notification'
  | 'report'
  | 'simulation'
  | 'end';

export interface StreamEvent {
  seq: number;
  type: StreamEventType;
  at: string;
  payload?: unknown;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface TransactionQuery {
  search?: string;
  accountId?: string;
  risk?: RiskLevel | '';
  status?: TransactionStatus | '';
  /** Devise du filtre de montant : les bornes sont en unités mineures de cette devise. */
  currency?: string;
  minAmountMinor?: number;
  maxAmountMinor?: number;
  page: number;
  pageSize: number;
}

export interface AccountQuery {
  search?: string;
  risk?: RiskLevel | '';
  protectedOnly?: boolean;
  exposedOnly?: boolean;
  page: number;
  pageSize: number;
}

export type ControlAction =
  | { action: 'start' }
  | { action: 'pause' }
  | { action: 'resume' }
  | { action: 'reset' }
  | { action: 'speed'; speed: number }
  /** Arrêt définitif d'un rejeu (mode API : POST /agent/runs/{id}/stop). */
  | { action: 'stop' };

export interface CreateScenarioInput {
  type: ScenarioType;
  accounts: number;
  txPerTick: number;
  seed: number;
  /** Mode API : `fallback` (secours déterministe) ou `llm` (fournisseur configuré côté backend). */
  agentMode?: AgentRunMode;
  /** Mode API : tirer une nouvelle graine à chaque démarrage (vrai par défaut). */
  randomSeed?: boolean;
}

export type AgentRunMode = 'fallback' | 'llm';
