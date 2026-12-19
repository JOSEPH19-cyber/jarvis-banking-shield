import type {
  AgentPhase,
  AgentStatus,
  CampaignStatus,
  Channel,
  DecisionEngine,
  ConnectionState,
  DecisionStatus,
  EvidenceKind,
  ProtectionKind,
  RelationKind,
  RiskLevel,
  ScenarioType,
  Severity,
  SimulationStatus,
  TransactionStatus,
} from '@/types';

export const riskLabel: Record<RiskLevel, string> = {
  low: 'Faible',
  moderate: 'Modéré',
  high: 'Élevé',
  critical: 'Critique',
};

export const riskOrder: RiskLevel[] = ['low', 'moderate', 'high', 'critical'];

export const riskColor: Record<RiskLevel, string> = {
  low: 'rgb(var(--c-ok))',
  moderate: 'rgb(var(--c-watch))',
  high: 'rgb(var(--c-high))',
  critical: 'rgb(var(--c-critical))',
};

export const protectionLabel: Record<ProtectionKind, string> = {
  normal: 'Fonctionnement normal',
  enhanced_monitoring: 'Surveillance renforcée',
  step_up_auth: 'Authentification supplémentaire',
  transaction_hold: 'Suspension ciblée de transaction',
};

export const protectionShort: Record<ProtectionKind, string> = {
  normal: 'Aucune',
  enhanced_monitoring: 'Surveillance',
  step_up_auth: 'Auth. renforcée',
  transaction_hold: 'Suspension',
};

export const channelLabel: Record<Channel, string> = {
  mobile: 'Application mobile',
  web: 'Banque en ligne',
  branch: 'Agence',
  atm: 'Distributeur',
  agency: 'Agence',
  mobile_money: 'Mobile money',
  pos: 'Terminal de paiement',
};

export const txStatusLabel: Record<TransactionStatus, string> = {
  approved: 'Exécutée',
  under_review: 'En examen',
  step_up_required: 'Auth. demandée',
  step_up_passed: 'Auth. réussie',
  step_up_failed: 'Auth. échouée — bloquée',
  held: 'Suspendue',
  released: 'Libérée',
};

export const campaignStatusLabel: Record<CampaignStatus, string> = {
  candidate: 'Candidate',
  analyzing: "En cours d'analyse",
  containment: 'Sous confinement',
  monitoring: 'Sous surveillance',
  closed: 'Clôturée',
};

export const phaseLabel: Record<AgentPhase, string> = {
  idle: 'En attente',
  observe: 'Observer',
  understand: 'Comprendre',
  anticipate: 'Anticiper',
  act: 'Agir',
  verify: 'Vérifier',
};

export const agentPhases: AgentPhase[] = ['observe', 'understand', 'anticipate', 'act', 'verify'];

export const agentStatusLabel: Record<AgentStatus, string> = {
  idle: 'En veille',
  active: 'Actif',
  degraded: 'Mode dégradé',
  offline: 'Hors ligne',
};

/**
 * État du moteur de décision, identique sur toutes les pages.
 * Le secours déterministe choisi n'est pas une panne : il est présenté en ton neutre.
 */
export function modelStatus(engine: DecisionEngine | undefined, available: boolean) {
  if (engine === 'deterministic') return { label: 'Secours déterministe (sans modèle IA)', badge: 'Non utilisé', tone: 'neutral' as const, warning: false };
  if (engine === 'degraded' || !available) return { label: 'Modèle IA indisponible — contrôle humain renforcé', badge: 'Indisponible', tone: 'watch' as const, warning: true };
  return { label: 'Modèle IA disponible', badge: 'Disponible', tone: 'ok' as const, warning: false };
}

export const decisionStatusLabel: Record<DecisionStatus, string> = {
  proposed: 'Proposée',
  authorized: 'Autorisée',
  refused: 'Refusée',
  pending_human: 'Validation humaine requise',
  executed: 'Exécutée',
};

export const severityLabel: Record<Severity, string> = {
  info: 'Information',
  low: 'Faible',
  medium: 'Moyenne',
  high: 'Élevée',
  critical: 'Critique',
};

export const connectionLabel: Record<ConnectionState, string> = {
  idle: 'Aucun flux',
  connecting: 'Connexion…',
  connected: 'Connecté',
  reconnecting: 'Reconnexion…',
  disconnected: 'Déconnecté',
  finished: 'Simulation terminée',
};

export const simulationStatusLabel: Record<SimulationStatus, string> = {
  idle: 'Prête',
  running: 'En cours',
  paused: 'En pause',
  finished: 'Terminée',
};

export const scenarioLabel: Record<ScenarioType, string> = {
  coordinated_fraud: 'Campagne de fraude coordonnée',
  benign_similarity: 'Ressemblance bénigne entre transactions',
  protection_expiry: 'Adaptation et expiration des protections',
  ai_unavailable: 'Indisponibilité du modèle IA et contrôle humain',
};

export const scenarioDescription: Record<ScenarioType, string> = {
  coordinated_fraud:
    "Plusieurs comptes subissent des virements atypiques vers un même bénéficiaire. JARVIS corrèle, anticipe les comptes exposés et déploie le bouclier.",
  benign_similarity:
    "Des paiements similaires apparaissent (frais scolaires de rentrée). JARVIS vérifie et conclut à une ressemblance bénigne : aucune mesure forte.",
  protection_expiry:
    "Les protections sont réévaluées : levées quand la menace disparaît, renforcées lorsqu'une nouvelle vague est observée.",
  ai_unavailable:
    "Le modèle IA devient indisponible : JARVIS passe en mode dégradé et les mesures fortes exigent une validation humaine.",
};

export const evidenceKindLabel: Record<EvidenceKind, string> = {
  device: 'Empreinte d’appareil',
  ip_range: 'Plage IP',
  beneficiary: 'Bénéficiaire',
  timing: 'Fenêtre temporelle',
  amount_pattern: 'Motif de montant',
  merchant: 'Commerçant identifié',
};

export const relationLabel: Record<RelationKind, string> = {
  initiated: 'Transaction émise',
  paid_to: 'Paiement vers',
  shares_signal: 'Signal commun',
  part_of: 'Rattaché à la campagne',
  exposed_via: 'Exposition via',
};
