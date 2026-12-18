import type { ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react';
import { errorMessage } from '@/api/errors';
import { Button } from './Button';
import { cx } from '@/utils/format';

export function LoadingState({ rows = 4, label = 'Chargement des données…', className }: { rows?: number; label?: string; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={cx('space-y-2', className)}>
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-9 animate-pulse rounded-md bg-panel-raised/70" style={{ opacity: 1 - i * 0.15 }} />
      ))}
    </div>
  );
}

export function EmptyState({ title, description, icon, action, className }: { title: string; description?: ReactNode; icon?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cx('flex flex-col items-center justify-center gap-2 px-4 py-10 text-center', className)}>
      <span className="grid h-11 w-11 place-items-center rounded-full bg-panel-raised text-ink-muted" aria-hidden>
        {icon ?? <Inbox className="h-5 w-5" />}
      </span>
      <p className="text-sm font-medium text-ink">{title}</p>
      {description && <p className="max-w-md text-xs text-ink-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  return (
    <div role="alert" className={cx('flex flex-col items-center justify-center gap-2 px-4 py-10 text-center', className)}>
      <span className="grid h-11 w-11 place-items-center rounded-full bg-critical-soft text-critical" aria-hidden>
        <AlertTriangle className="h-5 w-5" />
      </span>
      <p className="text-sm font-medium text-ink">Impossible de charger les données</p>
      <p className="max-w-md text-xs text-ink-muted">{errorMessage(error)}</p>
      {onRetry && (
        <Button size="sm" className="mt-2" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={onRetry}>
          Réessayer
        </Button>
      )}
    </div>
  );
}

interface QueryViewProps<T> {
  query: UseQueryResult<T>;
  isEmpty?: (data: T) => boolean;
  empty?: ReactNode;
  loading?: ReactNode;
  children: (data: T) => ReactNode;
}

/** Gère uniformément les états chargement / erreur / vide / succès d'une requête. */
export function QueryView<T>({ query, isEmpty, empty, loading, children }: QueryViewProps<T>) {
  if (query.isPending && query.fetchStatus !== 'idle') return <>{loading ?? <LoadingState />}</>;
  if (query.isError && query.data === undefined) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  if (query.data === undefined) return <>{empty ?? <EmptyState title="Aucune donnée disponible" />}</>;
  if (isEmpty?.(query.data)) return <>{empty ?? <EmptyState title="Aucune donnée disponible" />}</>;
  return <>{children(query.data)}</>;
}
