import type { Money } from '@/types';
import { DATA_MODE } from '@/api/config';

const fractionCache = new Map<string, number>();

/** Nombre de décimales de la devise, déduit de la norme ISO 4217 via Intl (ne suppose pas 2). */
export function currencyFractionDigits(currency: string): number {
  const cached = fractionCache.get(currency);
  if (cached !== undefined) return cached;
  let digits = 2;
  try {
    digits = new Intl.NumberFormat('fr-FR', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    digits = 2;
  }
  fractionCache.set(currency, digits);
  return digits;
}

export function minorToMajor(amountMinor: number, currency: string): number {
  return amountMinor / 10 ** currencyFractionDigits(currency);
}

export function majorToMinor(amount: number, currency: string): number {
  return Math.round(amount * 10 ** currencyFractionDigits(currency));
}

export function formatMoney(money: Money | null | undefined, opts: { compact?: boolean } = {}): string {
  if (!money) return '—';
  const digits = currencyFractionDigits(money.currency);
  try {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: money.currency,
      notation: opts.compact ? 'compact' : 'standard',
      minimumFractionDigits: opts.compact ? 0 : digits,
      maximumFractionDigits: opts.compact ? 1 : digits,
    }).format(minorToMajor(money.amountMinor, money.currency));
  } catch {
    return `${minorToMajor(money.amountMinor, money.currency).toFixed(digits)} ${money.currency}`;
  }
}

const nf = new Intl.NumberFormat('fr-FR');
export const formatNumber = (n: number | null | undefined) => (n == null ? '—' : nf.format(n));

export const formatPercent = (ratio: number | null | undefined, digits = 1) =>
  ratio == null ? '—' : `${(ratio * 100).toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })} %`;

/**
 * Heure d'un événement. En mode API, l'horloge simulée du rejeu couvre plusieurs jours :
 * on affiche alors aussi le jour et le mois (« 16/05 02:26 »).
 */
export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  if (DATA_MODE === 'api') {
    return new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }
  return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatDuration(sec: number | null | undefined): string {
  if (sec == null) return '—';
  if (sec < 60) return `${Math.round(sec)} s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return s ? `${m} min ${s} s` : `${m} min`;
}

export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}
