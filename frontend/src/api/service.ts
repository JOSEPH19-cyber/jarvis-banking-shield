import type {
  Account,
  AccountDetail,
  AccountQuery,
  AgentActivity,
  AgentState,
  Anomaly,
  Campaign,
  ClientNotification,
  ControlAction,
  CreateScenarioInput,
  DashboardSummary,
  DataOrigin,
  Decision,
  EvaluationMetrics,
  ExposureAssessment,
  GraphData,
  IncidentReport,
  OperatingMode,
  Page,
  Protection,
  SimulationState,
  SocAlert,
  StreamEvent,
  SystemStatus,
  Transaction,
  TransactionDetail,
  TransactionQuery,
} from '@/types';

/**
 * Contrat unique de la couche de données. Les composants ne dépendent que de
 * cette interface : passer du mode Mock au mode API ne modifie aucun composant.
 */
export interface JarvisService {
  origin: DataOrigin;
  // Simulation
  getSimulation(): Promise<SimulationState>;
  createScenario(input: CreateScenarioInput): Promise<SimulationState>;
  control(scenarioId: string, action: ControlAction): Promise<SimulationState>;
  // Lecture
  getDashboard(scenarioId: string): Promise<DashboardSummary>;
  listTransactions(scenarioId: string, q: TransactionQuery): Promise<Page<Transaction>>;
  getTransaction(scenarioId: string, id: string): Promise<TransactionDetail>;
  listAccounts(scenarioId: string, q: AccountQuery): Promise<Page<Account>>;
  getAccount(scenarioId: string, id: string): Promise<AccountDetail>;
  listAnomalies(scenarioId: string): Promise<Anomaly[]>;
  listCampaigns(scenarioId: string): Promise<Campaign[]>;
  getCampaign(scenarioId: string, id: string): Promise<Campaign>;
  getGraph(scenarioId: string, campaignId: string): Promise<GraphData>;
  listExposures(scenarioId: string): Promise<ExposureAssessment[]>;
  listProtections(scenarioId: string): Promise<Protection[]>;
  getAgentState(scenarioId: string): Promise<AgentState>;
  listAgentActivity(scenarioId: string): Promise<AgentActivity[]>;
  listAlerts(scenarioId: string): Promise<SocAlert[]>;
  listNotifications(scenarioId: string): Promise<ClientNotification[]>;
  listReports(scenarioId: string): Promise<IncidentReport[]>;
  getReport(scenarioId: string, id: string): Promise<IncidentReport>;
  getMetrics(scenarioId: string): Promise<EvaluationMetrics>;
  getSystemStatus(): Promise<SystemStatus>;
  // Actions utilisateur autorisées (les décisions restent prises par le backend)
  resolveDecision(scenarioId: string, decisionId: string, approve: boolean): Promise<Decision>;
  acknowledgeAlert(scenarioId: string, alertId: string): Promise<void>;
  setMode(scenarioId: string, mode: OperatingMode): Promise<void>;
  // Temps réel
  openStream(scenarioId: string, after: number, handlers: StreamTransportHandlers): () => void;
}

export interface StreamTransportHandlers {
  onOpen: () => void;
  onEvent: (e: StreamEvent) => void;
  onError: () => void;
}
