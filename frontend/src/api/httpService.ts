/**
 * Implémentation HTTP vers le backend FastAPI (dossier backend/, contrat API_CONTRACT.md).
 *
 * Le backend organise la démonstration autour d'un rejeu JARVIS :
 *   - POST /agent/runs démarre un rejeu (un seul à la fois, 409 sinon) ;
 *   - GET /agent/runs/{id} donne son état ; POST /agent/runs/{id}/stop l'arrête ;
 *   - GET /agent/runs/{id}/stream diffuse son journal complet (SSE, curseur `after`).
 * Le « scénario » de l'interface correspond donc à un rejeu JARVIS. Toutes les vues
 * (tableau de bord, transactions, comptes, graphe, décisions, rapports…) sont
 * projetées à partir de ce journal par RunProjection, sans données inventées.
 */
import type { CreateScenarioInput, EvaluationMetrics, SecurityPolicy, SimulationState, StreamEvent, SystemStatus } from '@/types';
import { API_BASE_URL } from './config';
import { ApiError } from './errors';
import type { JarvisService } from './service';
import { KIND_TO_STREAM, RunProjection } from './backend/projection';
import type { BAgentEvent, BApproval, BRunMode, BRunState, BTool } from './backend/types';

const RUN_KEY = 'jarvis.api.runId';
const CONFIG_KEY = 'jarvis.api.runConfig';
const SOC_TOKEN_KEY = 'jarvis.api.socToken';
/** Alertes prises en compte : le backend ne les enregistre pas, on les garde dans le navigateur pour le rejeu courant. */
const ACK_KEY = 'jarvis.api.acknowledged';

/** Identifiant affiché tant qu'aucun rejeu n'a été démarré sur le backend. */
export const DRAFT_RUN_ID = 'rejeu-a-demarrer';

export interface RunConfig {
  /** Graine du dernier rejeu démarré, ou graine fixe choisie. Le backend génère les mêmes données pour une même graine. */
  seed: number;
  /** 30 à 3 000 comptes (contrainte du backend). */
  accounts: number;
  mode: BRunMode;
  /** Vrai : une nouvelle graine est tirée à chaque démarrage, donc des données différentes à chaque rejeu. */
  randomSeed: boolean;
}

const DEFAULT_CONFIG: RunConfig = { seed: 42, accounts: 1000, mode: 'fallback', randomSeed: true };

/** Graine aléatoire dans l'intervalle accepté par le backend (0 à 2^32 − 1). */
function drawSeed(): number {
  try {
    return crypto.getRandomValues(new Uint32Array(1))[0];
  } catch {
    return Math.floor(Math.random() * 2 ** 32);
  }
}

// ───────────── Stockage local ─────────────

function read(storage: Storage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function write(storage: Storage, key: string, value: string | null) {
  try {
    if (value == null) storage.removeItem(key);
    else storage.setItem(key, value);
  } catch {
    /* stockage indisponible */
  }
}

export function getRunConfig(): RunConfig {
  try {
    const raw = read(localStorage, CONFIG_KEY);
    return raw ? { ...DEFAULT_CONFIG, ...(JSON.parse(raw) as Partial<RunConfig>) } : DEFAULT_CONFIG;
  } catch {
    return DEFAULT_CONFIG;
  }
}

/** Secret SOC local : conservé pour la session de l'onglet uniquement, jamais dans un fichier. */
export function getSocToken(): string | null {
  return read(sessionStorage, SOC_TOKEN_KEY);
}

export function setSocToken(token: string | null) {
  write(sessionStorage, SOC_TOKEN_KEY, token && token.trim() ? token.trim() : null);
}

function readAcks(runId: string): string[] {
  try {
    const v = JSON.parse(read(localStorage, ACK_KEY) ?? 'null') as { runId?: string; ids?: string[] } | null;
    return v?.runId === runId && Array.isArray(v.ids) ? v.ids : [];
  } catch {
    return [];
  }
}

function saveAck(runId: string, alertId: string) {
  const ids = [...new Set([...readAcks(runId), alertId])];
  write(localStorage, ACK_KEY, JSON.stringify({ runId, ids }));
}

const storedRunId = () => read(localStorage, RUN_KEY);
const setStoredRunId = (id: string | null) => write(localStorage, RUN_KEY, id);

// ───────────── HTTP ─────────────

async function http<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    });
  } catch {
    throw new ApiError(`Backend injoignable (${API_BASE_URL}). Vérifiez qu'Uvicorn est démarré et que l'origine du frontend est autorisée (JARVIS_CORS_ORIGINS).`, null, 'network');
  }
  if (!res.ok) {
    let detail = '';
    try {
      const body = (await res.json()) as { detail?: unknown };
      detail = typeof body.detail === 'string' ? body.detail : Array.isArray(body.detail) ? 'Entrée invalide' : '';
    } catch {
      /* corps non JSON */
    }
    const message = detail ? `${detail} (${res.status})` : `Erreur backend ${res.status} sur ${path}`;
    throw new ApiError(message, res.status, res.status === 404 ? 'not_found' : 'http');
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const unsupported = (what: string) => new ApiError(`${what} : non proposé par le backend JARVIS.`, null, 'not_implemented');

// ───────────── Projection du rejeu courant ─────────────

let projection: RunProjection | null = null;
let lastRunState: BRunState | null = null;

function projectionFor(id: string): RunProjection {
  if (projection?.runId === id) return projection;
  // Requête pour un autre rejeu que celui suivi : vue vide, le flux la remplira.
  return new RunProjection(id, readAcks(id));
}

function ensureProjection(id: string): RunProjection {
  if (projection?.runId !== id) projection = new RunProjection(id, readAcks(id));
  return projection;
}

const notFound = (what: string) => new ApiError(`${what} introuvable dans le rejeu courant.`, 404, 'not_found');

function toSimulation(state: BRunState | null, cfg: RunConfig): SimulationState {
  const p = state ? projectionFor(state.id) : null;
  const finished = !!state && state.status !== 'running';
  const tick = p?.elapsedSeconds() ?? 0;
  return {
    scenarioId: state?.id ?? DRAFT_RUN_ID,
    scenarioType: null,
    agentMode: state?.mode ?? cfg.mode,
    stopping: !!state && state.status === 'running' && state.stopped,
    status: !state ? 'idle' : state.status === 'running' ? 'running' : 'finished',
    speed: 1,
    tick,
    totalTicks: finished ? Math.max(tick, 1) : 0,
    lastSeq: p?.lastSeq ?? 0,
    stageIndex: p ? (finished && p.stageIndex >= 5 ? 6 : p.stageIndex) : 0,
    accountsCount: cfg.accounts,
    txPerTick: 0,
    seed: cfg.seed,
    randomSeed: cfg.randomSeed,
  };
}

/** Politiques appliquées par le moteur déterministe du backend (backend/ARCHITECTURE.md, phases 3 et 4). */
const BACKEND_POLICIES: SecurityPolicy[] = [
  { id: 'monitor', name: 'Surveillance renforcée', description: 'Exposition modérée (indice ≥ 0,23). Expire après 45 minutes.', riskLevel: 'moderate', measure: 'enhanced_monitoring', allowed: true, requiresHuman: false, maxDurationMin: 45 },
  { id: 'challenge', name: 'Authentification supplémentaire', description: 'Exposition élevée (indice ≥ 0,58 avec deux familles de signaux). Retirée après une vérification réussie.', riskLevel: 'high', measure: 'step_up_auth', allowed: true, requiresHuman: false, maxDurationMin: 90 },
  { id: 'suspend', name: 'Suspension ciblée de transaction', description: 'Transaction courante avec anomalie ≥ 0,995, campagne active et preuve indépendante. Suspension automatique interdite dans le rejeu JARVIS : approbation SOC requise.', riskLevel: 'critical', measure: 'transaction_hold', allowed: true, requiresHuman: true, maxDurationMin: null },
  { id: 'account', name: 'Restriction durable de compte', description: "Hors périmètre du prototype : aucune interface d'approbation durable.", riskLevel: 'critical', measure: 'account_suspension', allowed: false, requiresHuman: true, maxDurationMin: null },
];

async function fetchRun(id: string): Promise<BRunState | null> {
  try {
    const s = await http<BRunState>(`/agent/runs/${id}`);
    lastRunState = s;
    return s;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) {
      setStoredRunId(null);
      lastRunState = null;
      return null;
    }
    throw e;
  }
}

export const httpService: JarvisService = {
  origin: 'api',

  async getSimulation() {
    const cfg = getRunConfig();
    const id = storedRunId();
    return toSimulation(id ? await fetchRun(id) : null, cfg);
  },

  /** Prépare la configuration du prochain rejeu ; le rejeu démarre avec la commande « Démarrer ». */
  async createScenario(input: CreateScenarioInput) {
    const id = storedRunId();
    if (id && (await fetchRun(id))?.status === 'running') {
      throw new ApiError('Un rejeu JARVIS est en cours : arrêtez-le avant d’en préparer un autre.', 409, 'http');
    }
    const cfg: RunConfig = {
      seed: Math.max(0, Math.round(input.seed || 0)),
      accounts: Math.max(30, Math.min(3000, Math.round(input.accounts || DEFAULT_CONFIG.accounts))),
      mode: input.agentMode ?? 'fallback',
      randomSeed: input.randomSeed ?? true,
    };
    write(localStorage, CONFIG_KEY, JSON.stringify(cfg));
    setStoredRunId(null);
    projection = null;
    lastRunState = null;
    return toSimulation(null, cfg);
  },

  async control(id, action) {
    const cfg = getRunConfig();
    switch (action.action) {
      case 'start': {
        const token = getSocToken();
        // Graine aléatoire : nouvelles données à chaque rejeu. Graine fixe : rejeu identique (démonstration, reproduction d'un bug).
        const run: RunConfig = cfg.randomSeed ? { ...cfg, seed: drawSeed() } : cfg;
        const state = await http<BRunState>('/agent/runs', {
          method: 'POST',
          body: JSON.stringify({ seed: run.seed, accounts: run.accounts, mode: run.mode, ...(token ? { human_review: true } : {}) }),
        });
        // La graine utilisée est conservée pour l'afficher et pouvoir rejouer exactement ce rejeu.
        write(localStorage, CONFIG_KEY, JSON.stringify(run));
        setStoredRunId(state.id);
        lastRunState = state;
        ensureProjection(state.id);
        return toSimulation(state, run);
      }
      case 'stop': {
        if (id === DRAFT_RUN_ID) return toSimulation(null, cfg);
        const state = await http<BRunState>(`/agent/runs/${id}/stop`, { method: 'POST' });
        lastRunState = state;
        return toSimulation(state, cfg);
      }
      case 'reset': {
        if (id !== DRAFT_RUN_ID && lastRunState?.status === 'running') {
          await http<BRunState>(`/agent/runs/${id}/stop`, { method: 'POST' });
        }
        setStoredRunId(null);
        projection = null;
        lastRunState = null;
        return toSimulation(null, cfg);
      }
      case 'pause':
      case 'resume':
        throw unsupported('La pause d’un rejeu');
      case 'speed':
        throw unsupported('Le réglage de la vitesse');
    }
  },

  getDashboard: async (id) => projectionFor(id).getDashboard(),
  listTransactions: async (id, q) => projectionFor(id).listTransactions(q),
  async getTransaction(id, txId) {
    const t = projectionFor(id).getTransaction(txId);
    if (!t) throw notFound(`Transaction ${txId}`);
    return t;
  },
  listAccounts: async (id, q) => projectionFor(id).listAccounts(q),
  async getAccount(id, accId) {
    const a = projectionFor(id).getAccount(accId);
    if (!a) throw notFound(`Compte ${accId}`);
    return a;
  },
  listAnomalies: async (id) => projectionFor(id).listAnomalies(),
  listCampaigns: async (id) => projectionFor(id).listCampaigns(),
  async getCampaign(id, cId) {
    const c = projectionFor(id).getCampaign(cId);
    if (!c) throw notFound(`Campagne ${cId}`);
    return c;
  },
  async getGraph(id, cId) {
    const g = projectionFor(id).getGraph(cId);
    if (!g) throw notFound(`Sous-graphe de la campagne ${cId}`);
    return g;
  },
  listExposures: async (id) => projectionFor(id).listExposures(),
  listProtections: async (id) => projectionFor(id).listProtections(),
  getAgentState: async (id) => projectionFor(id).getAgentState(lastRunState?.id === id ? lastRunState.status : null),
  listAgentActivity: async (id) => projectionFor(id).listAgentActivity(),
  listAlerts: async (id) => projectionFor(id).listAlerts(),
  listNotifications: async (id) => projectionFor(id).listNotifications(),
  listReports: async (id) => projectionFor(id).listReports(),
  async getReport(id, rId) {
    const r = projectionFor(id).getReport(rId);
    if (!r) throw notFound(`Rapport ${rId}`);
    return r;
  },

  /** L'évaluation A/B/C du backend s'exécute hors API (python -m jarvis.evaluate_agent). */
  getMetrics: async (): Promise<EvaluationMetrics> => ({ available: false, scenario: null, reactive: null, proactive: null, lossSeries: [] }),

  async getSystemStatus() {
    let reachable = false;
    let latencyMs: number | null = null;
    let tools: BTool[] = [];
    const t0 = performance.now();
    try {
      await http<{ status: string }>('/health');
      reachable = true;
      latencyMs = Math.round(performance.now() - t0);
      tools = await http<BTool[]>('/agent/tools');
    } catch {
      /* état affiché comme indisponible */
    }
    const run = lastRunState;
    const p = run ? projectionFor(run.id) : null;
    const running = run?.status === 'running';
    const status: SystemStatus = {
      agent: { status: !reachable || p?.failed ? 'offline' : p?.degraded && running ? 'degraded' : running ? 'active' : 'idle', phase: running ? p?.listAgentActivity(1)[0]?.phase ?? 'observe' : 'idle' },
      mode: 'auto',
      model: {
        name: (run?.mode ?? getRunConfig().mode) === 'llm' ? 'Fournisseur LLM (configuré côté backend)' : 'Secours déterministe (mode fallback)',
        available: reachable && !p?.degraded,
        latencyMs: null,
        engine: p ? p.engine() : getRunConfig().mode === 'llm' ? 'model' : 'deterministic',
      },
      services: [
        { id: 'backend', name: 'API FastAPI JARVIS', status: reachable ? 'operational' : 'down', latencyMs },
        { id: 'tools', name: `Catalogue d'outils de l'agent (${tools.length})`, status: reachable && tools.length ? 'operational' : reachable ? 'degraded' : 'down', latencyMs: null },
        { id: 'soc', name: 'Contrôle SOC (secret local)', status: getSocToken() ? 'operational' : 'degraded', latencyMs: null },
      ],
      policies: BACKEND_POLICIES,
      backend: { baseUrl: API_BASE_URL, reachable, version: null },
    };
    return status;
  },

  async resolveDecision(id, approvalId, approve) {
    const token = getSocToken();
    if (!token) throw new ApiError('Secret SOC requis : renseignez-le dans Paramètres → Contrôle SOC.', 401, 'http');
    let approval: BApproval;
    try {
      approval = await http<BApproval>(`/agent/runs/${id}/approvals/${approvalId}/${approve ? 'approve' : 'refuse'}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) throw new ApiError('Secret SOC refusé par le backend.', 401, 'http');
      if (e instanceof ApiError && e.status === 409) throw new ApiError('Demande expirée ou déjà arbitrée.', 409, 'http');
      if (e instanceof ApiError && e.status === 503) throw new ApiError('Secret SOC non configuré côté backend (JARVIS_SOC_TOKEN).', 503, 'http');
      throw e;
    }
    return projectionFor(id).upsertApproval(approval);
  },

  async acknowledgeAlert(id, alertId) {
    saveAck(id, alertId);
    projectionFor(id).acknowledge(alertId);
  },

  async setMode() {
    throw unsupported('Le mode manuel (le contrôle humain passe par l’approbation SOC)');
  },

  openStream(id, after, h) {
    if (id === DRAFT_RUN_ID) {
      const t = setTimeout(() => h.onOpen(), 0);
      return () => clearTimeout(t);
    }
    const p = ensureProjection(id);
    const es = new EventSource(`${API_BASE_URL}/agent/runs/${id}/stream?after=${Math.max(0, Math.floor(after))}`);
    es.onopen = () => h.onOpen();
    es.addEventListener('agent', (msg) => {
      let ev: BAgentEvent;
      try {
        ev = JSON.parse((msg as MessageEvent).data) as BAgentEvent;
      } catch {
        return;
      }
      p.apply(ev);
      const out: StreamEvent = { seq: ev.sequence, type: KIND_TO_STREAM[ev.kind] ?? 'agent', at: new Date().toISOString(), payload: ev };
      h.onEvent(out);
    });
    es.addEventListener('complete', (msg) => {
      p.markComplete();
      // Le backend transmet l'état final : toutes les vues passent en « terminé » sans attendre la relecture périodique.
      let status: BRunState['status'] = 'complete';
      try {
        const s = (JSON.parse((msg as MessageEvent).data) as { status?: BRunState['status'] }).status;
        if (s) status = s;
      } catch {
        /* état par défaut : terminé */
      }
      if (lastRunState?.id === id) lastRunState = { ...lastRunState, status, stopped: lastRunState.stopped || status === 'stopped' };
      es.close();
      h.onEvent({ seq: p.lastSeq + 0.5, type: 'end', at: new Date().toISOString() });
    });
    // Le gestionnaire de flux rouvre avec ?after=<dernière séquence> après une coupure.
    es.onerror = () => {
      es.close();
      h.onError();
    };
    return () => es.close();
  },
};
