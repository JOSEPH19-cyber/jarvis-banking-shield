import { Link, useRouteError } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';

/** Écran d'erreur inattendue (évite l'écran technique par défaut). */
export function RouteError({ inline }: { inline?: boolean }) {
  const error = useRouteError();
  const message = error instanceof Error ? error.message : 'Erreur inconnue.';
  return (
    <div role="alert" className={inline ? 'py-16' : 'grid min-h-screen place-items-center bg-night px-4'}>
      <div className="mx-auto max-w-md text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-critical-soft text-critical" aria-hidden>
          <AlertTriangle className="h-6 w-6" />
        </span>
        <h1 className="mt-3 text-lg font-semibold text-ink">Cet écran a rencontré une erreur</h1>
        <p className="mt-1 text-sm text-ink-muted">Le reste de l'application reste disponible. Détail technique :</p>
        <p className="mt-2 break-words rounded-md bg-panel px-3 py-2 font-mono text-xs text-ink-muted">{message}</p>
        <div className="mt-4 flex justify-center gap-3 text-sm">
          <button type="button" onClick={() => window.location.reload()} className="text-jarvis hover:underline">
            Recharger
          </button>
          <Link to="/" className="text-jarvis hover:underline">
            Vue d'ensemble
          </Link>
        </div>
      </div>
    </div>
  );
}
