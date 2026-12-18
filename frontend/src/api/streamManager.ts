import type { ConnectionState, StreamEvent } from '@/types';
import type { JarvisService } from './service';

type Listener = (e: StreamEvent) => void;

/**
 * Gestion du flux SSE : conserve la dernière séquence reçue, ignore les doublons,
 * se reconnecte avec ?after=<lastSeq> et expose l'état de connexion.
 */
export class StreamManager {
  lastSeq = 0;
  received = 0;
  duplicates = 0;
  reconnections = 0;
  state: ConnectionState = 'idle';

  private close: (() => void) | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private attempts = 0;
  private scenarioId: string | null = null;
  private listeners = new Set<Listener>();
  private stateListeners = new Set<(s: ConnectionState) => void>();

  constructor(private service: JarvisService) {}

  onEvent(l: Listener): () => void {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  }

  onState(l: (s: ConnectionState) => void): () => void {
    this.stateListeners.add(l);
    return () => {
      this.stateListeners.delete(l);
    };
  }

  connect(scenarioId: string, resetSeq = false) {
    if (this.scenarioId !== scenarioId || resetSeq) {
      if (this.service.origin === 'api') this.lastSeq = 0;
    }
    this.scenarioId = scenarioId;
    this.attempts = 0;
    this.open(this.lastSeq > 0 ? 'reconnecting' : 'connecting');
  }

  disconnect() {
    this.clearRetry();
    this.close?.();
    this.close = null;
    this.scenarioId = null;
    this.setState('idle');
  }

  /** Reconnexion manuelle (bouton "Reconnecter"). */
  retryNow() {
    if (!this.scenarioId) return;
    this.attempts = 0;
    this.open('reconnecting');
  }

  markFinished() {
    this.setState('finished');
  }

  private open(initial: ConnectionState) {
    this.clearRetry();
    this.close?.();
    const id = this.scenarioId;
    if (!id) return;
    this.setState(initial);
    this.close = this.service.openStream(id, this.lastSeq, {
      onOpen: () => {
        this.attempts = 0;
        if (this.state !== 'finished') this.setState('connected');
      },
      onEvent: (e) => {
        if (e.seq <= this.lastSeq) {
          this.duplicates += 1;
          return;
        }
        this.lastSeq = e.seq;
        this.received += 1;
        if (this.state === 'connecting' || this.state === 'reconnecting') this.setState('connected');
        if (e.type === 'end') this.setState('finished');
        else if (this.state === 'finished' && e.type === 'simulation') this.setState('connected');
        this.listeners.forEach((l) => l(e));
      },
      onError: () => this.scheduleRetry(),
    });
  }

  private scheduleRetry() {
    this.close?.();
    this.close = null;
    this.attempts += 1;
    this.reconnections += 1;
    if (this.attempts > 6) {
      this.setState('disconnected');
      return;
    }
    this.setState('reconnecting');
    const delay = Math.min(10000, 500 * 2 ** (this.attempts - 1));
    this.retryTimer = setTimeout(() => this.open('reconnecting'), delay);
  }

  private clearRetry() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  private setState(s: ConnectionState) {
    if (this.state === s) return;
    this.state = s;
    this.stateListeners.forEach((l) => l(s));
  }
}
