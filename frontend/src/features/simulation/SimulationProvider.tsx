import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api';
import { qk, invalidationMap } from '@/api/queryKeys';
import { StreamManager } from '@/api/streamManager';
import type { ConnectionState, ControlAction, CreateScenarioInput, SimulationState, StreamEvent, StreamEventType } from '@/types';

interface SimulationCtx {
  sim: SimulationState | undefined;
  simLoading: boolean;
  simError: unknown;
  scenarioId: string | null;
  connection: ConnectionState;
  stream: StreamManager;
  control: (a: ControlAction) => Promise<SimulationState>;
  controlPending: boolean;
  createScenario: (i: CreateScenarioInput) => Promise<SimulationState>;
  createPending: boolean;
  subscribe: (l: (e: StreamEvent) => void) => () => void;
}

const Ctx = createContext<SimulationCtx | null>(null);

export const DEFAULT_SCENARIO: CreateScenarioInput = { type: 'coordinated_fraud', accounts: 1000, txPerTick: 6, seed: 2026 };

export function SimulationProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const streamRef = useRef<StreamManager>();
  if (!streamRef.current) streamRef.current = new StreamManager(api);
  const stream = streamRef.current;
  const [connection, setConnection] = useState<ConnectionState>(stream.state);
  const bootstrapped = useRef(false);

  const simQuery = useQuery({
    queryKey: qk.simulation,
    queryFn: () => api.getSimulation(),
    // Pendant un arrêt, l'état est relu plus souvent pour libérer les commandes dès que le backend a fini.
    refetchInterval: (q) => (api.origin !== 'api' ? false : q.state.data?.stopping ? 500 : 5000),
  });

  const createMutation = useMutation({
    mutationFn: (input: CreateScenarioInput) => api.createScenario(input),
    onSuccess: (s) => {
      qc.setQueryData(qk.simulation, s);
      qc.invalidateQueries();
    },
  });

  const controlMutation = useMutation({
    mutationFn: (a: ControlAction) => {
      const id = simQuery.data?.scenarioId;
      if (!id) throw new Error('Aucun scénario actif.');
      return api.control(id, a);
    },
    onSuccess: (s, a) => {
      if (s) qc.setQueryData(qk.simulation, s);
      if (a.action === 'reset' || a.action === 'start') qc.invalidateQueries();
    },
  });

  // En mode Mock, un scénario par défaut est préparé (non démarré) au premier chargement.
  useEffect(() => {
    if (bootstrapped.current || api.origin !== 'mock' || !simQuery.data) return;
    bootstrapped.current = true;
    if (!simQuery.data.scenarioId) createMutation.mutate(DEFAULT_SCENARIO);
  }, [simQuery.data, createMutation]);

  useEffect(() => stream.onState(setConnection), [stream]);

  const scenarioId = simQuery.data?.scenarioId ?? null;

  useEffect(() => {
    if (!scenarioId) return;
    stream.connect(scenarioId);
    return () => stream.disconnect();
  }, [scenarioId, stream]);

  useEffect(() => {
    if (simQuery.data?.status === 'finished') stream.markFinished();
  }, [simQuery.data?.status, stream]);

  // Regroupe les invalidations pour éviter de recharger à chaque événement.
  useEffect(() => {
    const pending = new Set<StreamEventType>();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      timer = null;
      const families = new Set<string>();
      pending.forEach((t) => invalidationMap[t]?.forEach((f) => families.add(f)));
      pending.clear();
      qc.invalidateQueries({ predicate: (q) => families.has(String(q.queryKey[0])) });
    };
    return stream.onEvent((e) => {
      pending.add(e.type);
      if (!timer) timer = setTimeout(flush, 600);
    });
  }, [qc, stream]);

  const subscribe = useCallback((l: (e: StreamEvent) => void) => stream.onEvent(l), [stream]);

  const value = useMemo<SimulationCtx>(
    () => ({
      sim: simQuery.data,
      simLoading: simQuery.isLoading,
      simError: simQuery.error,
      scenarioId,
      connection,
      stream,
      control: controlMutation.mutateAsync,
      controlPending: controlMutation.isPending,
      createScenario: createMutation.mutateAsync,
      createPending: createMutation.isPending,
      subscribe,
    }),
    [simQuery.data, simQuery.isLoading, simQuery.error, scenarioId, connection, stream, controlMutation.mutateAsync, controlMutation.isPending, createMutation.mutateAsync, createMutation.isPending, subscribe],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSimulation() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSimulation doit être utilisé dans SimulationProvider');
  return v;
}
