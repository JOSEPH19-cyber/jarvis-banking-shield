import { Pause, Play, RotateCcw } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { useSimulation } from '@/features/simulation/SimulationProvider';
import { useRole } from '@/features/simulation/roles';

/** Commandes compactes de lecture de la simulation (démarrer / pause / reprendre / rejouer). */
export function SimulationControls({ size = 'sm' }: { size?: 'sm' | 'md' }) {
  const { sim, control, controlPending } = useSimulation();
  const { can } = useRole();
  if (!sim?.scenarioId) return null;
  const allowed = can('control_simulation');
  const title = allowed ? undefined : 'Réservé au responsable de sécurité ou à l’administrateur';
  if (sim.status === 'running')
    return (
      <Button size={size} onClick={() => control({ action: 'pause' })} loading={controlPending} disabled={!allowed} title={title} icon={<Pause className="h-4 w-4" />}>
        Pause
      </Button>
    );
  if (sim.status === 'paused')
    return (
      <Button size={size} variant="primary" onClick={() => control({ action: 'resume' })} loading={controlPending} disabled={!allowed} title={title} icon={<Play className="h-4 w-4" />}>
        Reprendre
      </Button>
    );
  if (sim.status === 'finished')
    return (
      <Button size={size} onClick={() => control({ action: 'start' })} loading={controlPending} disabled={!allowed} title={title} icon={<RotateCcw className="h-4 w-4" />}>
        Rejouer
      </Button>
    );
  return (
    <Button size={size} variant="primary" onClick={() => control({ action: 'start' })} loading={controlPending} disabled={!allowed} title={title} icon={<Play className="h-4 w-4" />}>
      Démarrer
    </Button>
  );
}
