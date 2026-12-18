import type { KeyboardEvent, ReactNode } from 'react';
import { cx } from '@/utils/format';

export interface Column<T> {
  key: string;
  header: ReactNode;
  render: (row: T) => ReactNode;
  className?: string;
  /** Masque la colonne sous ce point de rupture. */
  hideBelow?: 'sm' | 'md' | 'lg' | 'xl';
}

const hide = { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell', xl: 'hidden xl:table-cell' };

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  caption: string;
  onRowClick?: (row: T) => void;
  rowLabel?: (row: T) => string;
  highlight?: (row: T) => boolean;
}

export function DataTable<T>({ columns, rows, rowKey, caption, onRowClick, rowLabel, highlight }: DataTableProps<T>) {
  const onKey = (e: KeyboardEvent, row: T) => {
    if (onRowClick && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      onRowClick(row);
    }
  };
  return (
    <div className="-mx-4 overflow-x-auto">
      <table className="w-full min-w-[560px] border-collapse text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-panel-line text-left text-[11px] uppercase tracking-wide text-ink-muted">
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cx('whitespace-nowrap px-4 py-2 font-medium', c.hideBelow && hide[c.hideBelow], c.className)}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              tabIndex={onRowClick ? 0 : undefined}
              aria-label={onRowClick && rowLabel ? rowLabel(row) : undefined}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              onKeyDown={(e) => onKey(e, row)}
              className={cx(
                'border-b border-panel-line/50 transition-colors',
                onRowClick && 'cursor-pointer hover:bg-panel-raised/60 focus-visible:bg-panel-raised/60',
                highlight?.(row) && 'bg-critical/[0.04]',
              )}
            >
              {columns.map((c) => (
                <td key={c.key} className={cx('whitespace-nowrap px-4 py-2.5', c.hideBelow && hide[c.hideBelow], c.className)}>
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
