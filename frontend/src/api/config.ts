import type { DataOrigin } from '@/types';

const MODE_KEY = 'jarvis.dataMode';

function readOverride(): DataOrigin | null {
  try {
    const v = localStorage.getItem(MODE_KEY);
    return v === 'mock' || v === 'api' ? v : null;
  } catch {
    return null;
  }
}

/** Mode de données : surcharge locale (Paramètres) > variable VITE_DATA_MODE > "mock". */
export const DATA_MODE: DataOrigin = readOverride() ?? (import.meta.env.VITE_DATA_MODE === 'api' ? 'api' : 'mock');

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8000').replace(/\/$/, '');

/** Change le mode de données puis recharge l'application pour reconstruire la couche de services. */
export function switchDataMode(mode: DataOrigin) {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    /* stockage indisponible : le mode ne sera pas mémorisé */
  }
  window.location.reload();
}
