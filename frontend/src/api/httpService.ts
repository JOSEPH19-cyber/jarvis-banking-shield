/**
 * Implémentation HTTP vers le backend FastAPI.
 * Routes démontrées (phase 1) : POST /scenarios, GET /scenarios/{id}/stream?after=.
 * Les autres routes suivent le contrat PROPOSÉ (section 21 du CDC) et devront être
 * confirmées dans http://127.0.0.1:8000/docs. Une route absente produit un état
 * d'erreur explicite dans l'interface, jamais de données inventées.
 */
import type { SimulationState, StreamEvent, StreamEventType, SystemStatus } from '@/types';
import { API_BASE_URL } from './config';
import { ApiError } from './errors';
import type { JarvisService } from './service';

const SCENARIO_KEY = 'jarvis.api.scenarioId';

async function http<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    });
  } catch {
    throw new ApiError(`Backend injoignable (${API_BASE_URL}). Vérifiez que FastAPI est démarré.`, null, 'network');
  }
  if (res.status === 404) throw new ApiError(`Route non disponible côté backend : ${path}`, 404, 'not_implemented');
  if (!res.ok) throw new ApiError(`Erreur backend ${res.status} sur ${path}`, res.status, 'http');
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const qs = (params: object) => {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '' && v !== null) sp.set(k, String(v));
  });
  const s = sp.toString();
  return s ? `?${s}` : '';
};

function storedScenario(): string | null {
  try {
    return localStorage.getItem(SCENARIO_KEY);
  } catch {
    return null;
  }
}

const EVENT_TYPES: StreamEventType[] = [
  'transaction', 'anomaly', 'campaign', 'graph', 'exposure', 'protection', 'decision',
  'agent', 'alert', 'notification', 'report', 'simulation', 'end',
];

/** Adapte un message SSE brut au format StreamEvent (à ajuster au schéma réel du backend). */
function normalize(msg: MessageEvent, fallbackType: string): StreamEvent | null {
  let data: Record<string, unknown> = {};
  try {
    data = msg.data ? JSON.parse(msg.data) : {};
  } catch {
    return null;
  }
  const seq = Number(data.seq ?? data.sequence ?? msg.lastEventId);
  if (!Number.isFinite(seq)) return null;
  const type = (data.type as StreamEventType) ?? (fallbackType === 'message' ? 'transaction' : (fallbackType as StreamEventType));
  return { seq, type, at: String(data.at ?? data.timestamp ?? new Date().toISOString()), payload: data.payload ?? data };
}

export const httpService: JarvisService = {
  origin: 'api',
  async getSimulation() {
    const id = storedScenario();
    const idle: SimulationState = {
      scenarioId: id, scenarioType: null, status: 'idle', speed: 1, tick: 0, totalTicks: 0,
      lastSeq: 0, stageIndex: 0, accountsCount: 0, txPerTick: 0, seed: 0,
    };
    if (!id) return { ...idle, scenarioId: null };
    try {
      return await http<SimulationState>(`/scenarios/${id}`);
    } catch (e) {
      if (e instanceof ApiError && e.kind === 'not_implemented') return idle;
      throw e;
    }
  },
  async createScenario(input) {
    const created = await http<Partial<SimulationState> & { id?: string; scenario_id?: string }>('/scenarios', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    const id = String(created.scenarioId ?? created.id ?? created.scenario_id ?? '');
    try {
      localStorage.setItem(SCENARIO_KEY, id);
    } catch {
      /* ignore */
    }
    return {
      scenarioId: id, scenarioType: input.type, status: 'idle', speed: 1, tick: 0, totalTicks: 0,
      lastSeq: 0, stageIndex: 0, accountsCount: input.accounts, txPerTick: input.txPerTick, seed: input.seed,
      ...created,
    } as SimulationState;
  },
  control: (id, action) => http(`/scenarios/${id}/controls`, { method: 'POST', body: JSON.stringify(action) }),
  getDashboard: (id) => http(`/scenarios/${id}/dashboard`),
  listTransactions: (id, q) =>
    http(`/scenarios/${id}/transactions${qs({ search: q.search, account_id: q.accountId, risk: q.risk, status: q.status, currency: q.currency, min_amount: q.minAmountMinor, max_amount: q.maxAmountMinor, page: q.page, page_size: q.pageSize })}`),
  getTransaction: (id, txId) => http(`/scenarios/${id}/transactions/${txId}`),
  listAccounts: (id, q) =>
    http(`/scenarios/${id}/accounts${qs({ search: q.search, risk: q.risk, protected: q.protectedOnly || undefined, exposed: q.exposedOnly || undefined, page: q.page, page_size: q.pageSize })}`),
  getAccount: (id, accId) => http(`/scenarios/${id}/accounts/${accId}`),
  listAnomalies: (id) => http(`/scenarios/${id}/anomalies`),
  listCampaigns: (id) => http(`/scenarios/${id}/campaigns`),
  getCampaign: (id, cId) => http(`/scenarios/${id}/campaigns/${cId}`),
  getGraph: (id, cId) => http(`/scenarios/${id}/graph${qs({ campaign_id: cId })}`),
  listExposures: (id) => http(`/scenarios/${id}/exposures`),
  listProtections: (id) => http(`/scenarios/${id}/protections`),
  getAgentState: (id) => http(`/scenarios/${id}/agent`),
  listAgentActivity: (id) => http(`/scenarios/${id}/agent/activity`),
  listAlerts: (id) => http(`/scenarios/${id}/alerts`),
  listNotifications: (id) => http(`/scenarios/${id}/notifications`),
  listReports: (id) => http(`/scenarios/${id}/reports`),
  getReport: (id, rId) => http(`/scenarios/${id}/reports/${rId}`),
  getMetrics: (id) => http(`/scenarios/${id}/metrics`),
  async getSystemStatus() {
    let reachable = false;
    let version: string | null = null;
    try {
      const h = await http<{ status?: string; version?: string }>('/health');
      reachable = true;
      version = h?.version ?? null;
    } catch {
      reachable = false;
    }
    const status: SystemStatus = {
      agent: { status: reachable ? 'active' : 'offline', phase: 'idle' },
      mode: 'auto',
      model: { name: 'Non communiqué par le backend', available: reachable, latencyMs: null },
      services: [{ id: 'backend', name: 'Backend FastAPI', status: reachable ? 'operational' : 'down', latencyMs: null }],
      policies: [],
      backend: { baseUrl: API_BASE_URL, reachable, version },
    };
    return status;
  },
  resolveDecision: (id, dId, approve) =>
    http(`/scenarios/${id}/decisions/${dId}`, { method: 'POST', body: JSON.stringify({ approve }) }),
  acknowledgeAlert: (id, aId) => http(`/scenarios/${id}/alerts/${aId}/ack`, { method: 'POST' }),
  setMode: (id, mode) => http(`/scenarios/${id}/controls`, { method: 'POST', body: JSON.stringify({ action: 'mode', mode }) }),
  openStream(id, after, h) {
    const es = new EventSource(`${API_BASE_URL}/scenarios/${id}/stream${qs({ after })}`);
    es.onopen = () => h.onOpen();
    const handler = (type: string) => (msg: MessageEvent) => {
      const e = normalize(msg, type);
      if (e) h.onEvent(e);
    };
    es.onmessage = handler('message');
    EVENT_TYPES.forEach((t) => es.addEventListener(t, handler(t) as EventListener));
    // On ferme et on laisse le gestionnaire de flux rouvrir avec ?after=<dernière séquence>
    es.onerror = () => {
      es.close();
      h.onError();
    };
    return () => es.close();
  },
};
