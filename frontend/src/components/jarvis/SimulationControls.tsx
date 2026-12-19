import { useState } from 'react';
import { Pause, Play, RotateCcw, Square } from 'lucide-react';
import { DATA_MODE, errorMessage } from '@/api';
import type { ControlAction } from '@/types';
import { Button } from '@/components/common/Button';
import { useSimulation } from '@/features/simulation/SimulationProvider';
import { useRole } from '@/features/simulation/roles';

/** Commandes compactes de lecture de la simulation (démarrer / pause / reprendre / rejouer). */
export function SimulationControls({ size = 'sm' }: { size?: 'sm' | 'md' }) {
  const { sim, control: rawControl, controlPending } = useSimulation();
  const { can } = useRole();
  const [error, setError] = useState<string | null>(null);
  if (!sim?.scenarioId) return null;
  const control = (a: ControlAction) => {
    setError(null);
    rawControl(a).catch((e) => setError(errorMessage(e)));
  };
  const withError = (button: JSX.Element) => (
    <span className="inline-flex items-center gap-2">
      {button}
      {error && (
        <span role="alert" className="max-w-[16rem] truncate text-xs text-critical-ink" title={error}>
          {error}
        </span>
      )}
    </span>
  );
  const allowed = can('control_simulation');
  const title = allowed ? undefined : 'Réservé au responsable de sécurité ou à l’administrateur';
  // Le backend termine son lot en cours avant de s'arrêter : on le signale au lieu de laisser « Arrêter » actif.
  if (sim.status === 'running' && DATA_MODE === 'api' && sim.stopping)
    return withError(
      <Button size={size} loading disabled title="Le backend termine son lot en cours">
        Arrêt en cours…
      </Button>,
    );
  // Le backend ne sait pas suspendre un rejeu : on propose son arrêt définitif.
  if (sim.status === 'running' && DATA_MODE === 'api')
    return withError(
      <Button size={size} onClick={() => control({ action: 'stop' })} loading={controlPending} disabled={!allowed} title={title ?? 'Arrêter le rejeu JARVIS'} icon={<Square className="h-4 w-4" />}>
        Arrêter
      </Button>,
    );
  if (sim.status === 'running')
    return withError(
      <Button size={size} onClick={() => control({ action: 'pause' })} loading={controlPending} disabled={!allowed} title={title} icon={<Pause className="h-4 w-4" />}>
        Pause
      </Button>,
    );
  if (sim.status === 'paused')
    return withError(
      <Button size={size} variant="primary" onClick={() => control({ action: 'resume' })} loading={controlPending} disabled={!allowed} title={title} icon={<Play className="h-4 w-4" />}>
        Reprendre
      </Button>,
    );
  if (sim.status === 'finished')
    return withError(
      <Button size={size} onClick={() => control({ action: 'start' })} loading={controlPending} disabled={!allowed} title={title} icon={<RotateCcw className="h-4 w-4" />}>
        Rejouer
      </Button>,
    );
  return withError(
    <Button size={size} variant="primary" onClick={() => control({ action: 'start' })} loading={controlPending} disabled={!allowed} title={title} icon={<Play className="h-4 w-4" />}>
      Démarrer
    </Button>,
  );
}
