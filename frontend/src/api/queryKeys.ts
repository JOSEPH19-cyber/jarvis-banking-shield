import type { AccountQuery, StreamEventType, TransactionQuery } from '@/types';

export const qk = {
  simulation: ['simulation'] as const,
  system: ['system'] as const,
  dashboard: (s: string) => ['dashboard', s] as const,
  transactions: (s: string, q: TransactionQuery) => ['transactions', s, q] as const,
  transaction: (s: string, id: string) => ['transaction', s, id] as const,
  accounts: (s: string, q: AccountQuery) => ['accounts', s, q] as const,
  account: (s: string, id: string) => ['account', s, id] as const,
  anomalies: (s: string) => ['anomalies', s] as const,
  campaigns: (s: string) => ['campaigns', s] as const,
  campaign: (s: string, id: string) => ['campaign', s, id] as const,
  graph: (s: string, id: string) => ['graph', s, id] as const,
  exposures: (s: string) => ['exposures', s] as const,
  protections: (s: string) => ['protections', s] as const,
  agent: (s: string) => ['agent', s] as const,
  activity: (s: string) => ['activity', s] as const,
  alerts: (s: string) => ['alerts', s] as const,
  notifications: (s: string) => ['notifications', s] as const,
  reports: (s: string) => ['reports', s] as const,
  report: (s: string, id: string) => ['report', s, id] as const,
  metrics: (s: string) => ['metrics', s] as const,
};

/** Familles de requêtes à rafraîchir selon le type d'événement reçu sur le flux. */
export const invalidationMap: Record<StreamEventType, string[]> = {
  transaction: ['transactions', 'transaction', 'dashboard', 'account', 'accounts', 'simulation'],
  anomaly: ['anomalies', 'dashboard', 'accounts', 'account', 'activity', 'transactions', 'transaction'],
  campaign: ['campaigns', 'campaign', 'dashboard', 'agent', 'activity', 'alerts'],
  graph: ['graph', 'campaign'],
  exposure: ['exposures', 'accounts', 'account', 'dashboard', 'graph', 'campaign', 'campaigns', 'activity'],
  protection: ['protections', 'accounts', 'account', 'dashboard', 'graph', 'agent', 'activity', 'campaign', 'transactions', 'transaction'],
  decision: ['agent', 'activity', 'transactions', 'transaction', 'protections', 'campaign'],
  agent: ['agent', 'activity', 'system', 'alerts'],
  alert: ['alerts', 'dashboard'],
  notification: ['notifications', 'activity', 'account', 'campaign'],
  report: ['reports', 'report', 'campaign', 'campaigns', 'activity'],
  simulation: ['simulation', 'dashboard', 'agent', 'metrics', 'system', 'activity'],
  end: ['simulation', 'metrics', 'dashboard', 'agent', 'system', 'campaigns', 'campaign'],
};
