import { RefreshCw, WifiOff } from 'lucide-react';
import { useSimulation } from '@/features/simulation/SimulationProvider';
import { Button } from '@/components/common/Button';
import { API_BASE_URL, DATA_MODE } from '@/api';

/** Bandeau d'état visible lorsque le flux temps réel est interrompu. */
export function ConnectionBanner() {
  const { connection, stream, simError } = useSimulation();
  if (simError && DATA_MODE === 'api')
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-critical/40 bg-critical-soft px-4 py-2 text-sm text-critical-ink lg:px-6">
        <WifiOff className="h-4 w-4 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1">Backend injoignable ({API_BASE_URL}). Démarrez FastAPI ou repassez en mode Mock dans les Paramètres.</span>
      </div>
    );
  if (connection === 'reconnecting')
    return (
      <div role="status" className="flex items-center gap-2 border-b border-watch/30 bg-watch-soft px-4 py-2 text-sm text-watch lg:px-6">
        <RefreshCw className="h-4 w-4 animate-spin" aria-hidden />
        Flux interrompu — reconnexion en cours, reprise après la séquence <span className="font-mono">{stream.lastSeq}</span>.
      </div>
    );
  if (connection === 'disconnected')
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-critical/40 bg-critical-soft px-4 py-2 text-sm text-critical-ink lg:px-6">
        <WifiOff className="h-4 w-4 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1">Flux temps réel déconnecté. Les données affichées peuvent être obsolètes.</span>
        <Button size="sm" onClick={() => stream.retryNow()} icon={<RefreshCw className="h-3.5 w-3.5" />}>
          Reconnecter
        </Button>
      </div>
    );
  return null;
}
