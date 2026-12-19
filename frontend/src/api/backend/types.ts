/**
 * Types « fil » du backend FastAPI (voir backend/API_CONTRACT.md et backend/openapi.json).
 * Ils décrivent exactement ce que l'API renvoie ; la conversion vers les modèles
 * d'interface se fait dans projection.ts.
 */

export type BLevel = 'low' | 'moderate' | 'high' | 'critical';
export type BChannel = 'mobile' | 'web' | 'branch';
export type BRunStatus = 'running' | 'complete' | 'failed' | 'stopped';
export type BRunMode = 'fallback' | 'llm';

export interface BRunState {
  id: string;
  status: BRunStatus;
  mode: BRunMode;
  stopped: boolean;
}

export interface BEvidence {
  event_id: string;
  account_id: string;
  occurred_at: string;
  amount_minor: number;
  beneficiary_id: string;
  device_id: string;
  score: number;
}

export interface BFactor {
  feature: string;
  value: number;
  observed: number | string;
  profile_reference: number;
}

export interface BDetection {
  event_id: string;
  account_id: string;
  occurred_at: string;
  amount_minor: number;
  beneficiary_id: string;
  channel: BChannel;
  score: number;
  threshold: number;
  suspect: boolean;
  factors: BFactor[];
  profile: string;
  model_version: string;
  explanation: string;
  incident_status?: string;
}

export interface BOutcome {
  evidence: BEvidence;
  action: 'normal' | 'monitor' | 'challenge' | 'suspend';
  result: 'completed' | 'challenge_failed' | 'suspended';
  verification: 'passed' | 'failed' | 'not_requested';
}

export interface BCampaign {
  campaign_id: string;
  confirmed_at: string;
  confidence_index: number;
  evidence_ids: string[];
}

export interface BNode {
  id: string;
  type: 'account' | 'transaction' | 'campaign' | 'beneficiary' | 'device';
  observed_at: string;
}

export interface BRelation {
  id: string;
  type: 'initiated' | 'targets' | 'uses' | 'correlates';
  source: string;
  destination: string;
  observed_at: string;
  weight: number;
  provenance: string;
  evidence: BEvidence;
}

export interface BGraph {
  campaign: BCampaign;
  nodes: BNode[];
  relations: BRelation[];
}

export interface BContribution {
  family: 'beneficiary' | 'device';
  value: string;
  weight: number;
  rarity: number;
  recency: number;
  account_evidence: BEvidence;
  campaign_evidence: BEvidence;
}

export interface BExposure {
  account_id: string;
  campaign_id: string;
  index: number;
  level: BLevel;
  status: 'incident' | 'exposed' | 'unaffected';
  contributions: BContribution[];
  reason: string;
  evaluated_at: string;
  algorithm_version: string;
}

export interface BDecision {
  id: string;
  account_id: string;
  campaign_id: string | null;
  transaction_id: string | null;
  level: BLevel;
  action: 'normal' | 'monitor' | 'challenge' | 'suspend' | 'expire' | 'release';
  status: 'applied' | 'denied' | 'expired' | 'released';
  actor: 'simulation_engine' | 'simulation_probe';
  reason: string;
  evidence_ids: string[];
  occurred_at: string;
  expires_at: string | null;
  duration_seconds: number;
  /** Pour une expiration ou un retrait : identifiant de la décision d'application d'origine. */
  protection_id: string | null;
}

export interface BApproval {
  id: string;
  run_id: string;
  state: 'pending' | 'approved' | 'refused' | 'expired' | 'executed' | 'execution_failed';
  expires_unix: number;
  account_id: string;
  transaction_id: string;
  reason: string;
  expected_effect: string;
  duration_seconds: number;
  evidence: BEvidence[];
  reviewer: string | null;
}

export interface BPlan {
  campaign_id: string;
  stage: 'proposed' | 'completed';
  proposals: { account_id: string; level: BLevel }[];
  accounts_protected?: string[];
}

export interface BReview {
  decision_id?: string;
  account_id?: string;
  evidence_id?: string;
  result?: 'human_review_required' | 'released' | string;
  reason?: string;
}

export interface BNotification {
  account_id: string;
  event_id: string;
  previous_event_id: string;
  reason: string;
  message: string;
}

export interface BReport {
  campaign_id: string;
  facts: {
    chronology: BDetection[];
    accounts: string[];
    plan: BPlan;
    decisions: BDecision[];
    approvals: BApproval[];
    outcomes: BOutcome[];
  };
  hypotheses: string[];
  risks: string[];
  recommendations: string[];
}

export interface BIndicators {
  transactions: number;
  campaigns: number;
  completed: number;
  denied: number;
  exposed_accounts: number;
}

export interface BRiskSnapshot {
  graph: BGraph | null;
  exposures: BExposure[];
  at: string;
}

export type BAgentKind =
  | 'observation' | 'alert' | 'plan' | 'tool' | 'decision' | 'outcome' | 'review' | 'report'
  | 'notification' | 'degraded' | 'error' | 'approval' | 'transactions' | 'risk_snapshot' | 'indicators';

/** Événement du journal agentique, tel que diffusé par GET /agent/runs/{id}/stream (event: agent). */
export interface BAgentEvent {
  sequence: number;
  kind: BAgentKind;
  mode: BRunMode;
  payload: Record<string, unknown>;
}

export interface BTool {
  name: string;
  description: string;
  permission: string;
}
