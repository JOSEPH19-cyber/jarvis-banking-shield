import { keepPreviousData, useQuery, type QueryKey } from '@tanstack/react-query';
import { useSimulation } from '@/features/simulation/SimulationProvider';

/**
 * Requête liée au scénario actif : désactivée tant qu'aucun scénario n'existe.
 * Par défaut, conserve les données affichées pendant les rafraîchissements temps réel
 * (désactiver `keepPrevious` pour les vues de détail dont l'identifiant change).
 */
export function useScenarioQuery<T>(
  key: (scenarioId: string) => QueryKey,
  fn: (scenarioId: string) => Promise<T>,
  opts: { enabled?: boolean; keepPrevious?: boolean } = {},
) {
  const { scenarioId } = useSimulation();
  const { enabled = true, keepPrevious = true } = opts;
  return useQuery({
    queryKey: scenarioId ? key(scenarioId) : ['none'],
    queryFn: () => fn(scenarioId!),
    enabled: !!scenarioId && enabled,
    placeholderData: keepPrevious ? keepPreviousData : undefined,
  });
}
