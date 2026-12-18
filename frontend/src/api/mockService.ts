import { mockBackend, NotFound } from '@/mocks/engine';
import type { JarvisService } from './service';
import { ApiError } from './errors';

/** Simule la latence réseau et, si configuré, des erreurs serveur, pour exercer les états d'interface. */
async function respond<T>(fn: () => T): Promise<T> {
  const { latency, errorRate } = mockBackend.config;
  if (latency) await new Promise((r) => setTimeout(r, 120 + Math.random() * 260));
  if (errorRate > 0 && Math.random() < errorRate) {
    throw new ApiError('Erreur réseau simulée (503 Service indisponible).', 503, 'network');
  }
  try {
    return fn();
  } catch (e) {
    if (e instanceof NotFound) throw new ApiError(e.message, 404, 'not_found');
    throw e;
  }
}

export const mockService: JarvisService = {
  origin: 'mock',
  getSimulation: () => respond(() => mockBackend.getSimulation()),
  createScenario: (input) => respond(() => mockBackend.createScenario(input)),
  control: (_id, action) => respond(() => mockBackend.control(action)),
  getDashboard: () => respond(() => mockBackend.getDashboard()),
  listTransactions: (_id, q) => respond(() => mockBackend.listTransactions(q)),
  getTransaction: (_id, txId) => respond(() => mockBackend.getTransaction(txId)),
  listAccounts: (_id, q) => respond(() => mockBackend.listAccounts(q)),
  getAccount: (_id, accId) => respond(() => mockBackend.getAccount(accId)),
  listAnomalies: () => respond(() => mockBackend.listAnomalies()),
  listCampaigns: () => respond(() => mockBackend.listCampaigns()),
  getCampaign: (_id, cId) => respond(() => mockBackend.getCampaign(cId)),
  getGraph: (_id, cId) => respond(() => mockBackend.getGraph(cId)),
  listExposures: () => respond(() => mockBackend.listExposures()),
  listProtections: () => respond(() => mockBackend.listProtections()),
  getAgentState: () => respond(() => mockBackend.getAgentState()),
  listAgentActivity: () => respond(() => mockBackend.listAgentActivity()),
  listAlerts: () => respond(() => mockBackend.listAlerts()),
  listNotifications: () => respond(() => mockBackend.listNotifications()),
  listReports: () => respond(() => mockBackend.listReports()),
  getReport: (_id, rId) => respond(() => mockBackend.getReport(rId)),
  getMetrics: () => respond(() => mockBackend.getMetrics()),
  getSystemStatus: () => respond(() => mockBackend.getSystemStatus()),
  resolveDecision: (_id, dId, approve) => respond(() => mockBackend.resolveDecision(dId, approve)),
  acknowledgeAlert: (_id, aId) => respond(() => mockBackend.acknowledgeAlert(aId)),
  setMode: (_id, mode) => respond(() => mockBackend.setMode(mode)),
  openStream: (_id, after, h) => {
    let closed = false;
    const t = setTimeout(() => !closed && h.onOpen(), 150);
    const unsub = mockBackend.subscribe(after, h.onEvent, () => !closed && h.onError());
    return () => {
      closed = true;
      clearTimeout(t);
      unsub();
    };
  },
};
