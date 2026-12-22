import { RPC_PROTOCOL, RPC_VERSION } from '@swhi/system-contracts';
import {
  DEFAULT_CONFIRM_PROBE_TIMEOUT_MS,
  DEFAULT_INITIAL_PROBE_TIMEOUT_MS,
  type HostBridgeConnectionState,
} from './host-rpc-types';

export interface LivenessProbeHostAdapter {
  readonly generation: number;
  isDisposed(): boolean;
  isHandshakeCompleted(): boolean;
  getConnectionState(): HostBridgeConnectionState;
  setConnectionState(next: HostBridgeConnectionState): void;
  postPingMessage(message: {
    protocol: typeof RPC_PROTOCOL;
    version: typeof RPC_VERSION;
    kind: 'ping';
    probeId: string;
  }): boolean;
  markDisconnected(): void;
  onLivenessRecovered?(): void;
}

/**
 * Bounded two-phase transport-level liveness probe (`PROBING` -> `UNRESPONSIVE` -> `DISCONNECTED`)
 * used to distinguish benign same-document loads from genuine document navigations/crashes.
 */
export class LivenessProbeController {
  private readonly pendingProbeIds = new Set<string>();
  private activeInitialProbePromise: Promise<HostBridgeConnectionState> | null = null;
  private resolveInitialProbe: ((state: HostBridgeConnectionState) => void) | null = null;
  private initialProbeTimer: ReturnType<typeof setTimeout> | null = null;
  private confirmProbeTimer: ReturnType<typeof setTimeout> | null = null;
  private probeSeq = 0;

  clear(): void {
    if (this.initialProbeTimer !== null) {
      clearTimeout(this.initialProbeTimer);
      this.initialProbeTimer = null;
    }
    if (this.confirmProbeTimer !== null) {
      clearTimeout(this.confirmProbeTimer);
      this.confirmProbeTimer = null;
    }
    this.pendingProbeIds.clear();
  }

  settleWaiters(state: HostBridgeConnectionState): void {
    const resolve = this.resolveInitialProbe;
    this.resolveInitialProbe = null;
    this.activeInitialProbePromise = null;
    resolve?.(state);
  }

  private sendPing(host: LivenessProbeHostAdapter): string | null {
    if (host.isDisposed()) return null;
    this.probeSeq += 1;
    const probeId = `probe-${host.generation}-${this.probeSeq}`;
    this.pendingProbeIds.add(probeId);
    const posted = host.postPingMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'ping',
      probeId,
    });
    if (!posted) {
      this.pendingProbeIds.delete(probeId);
      return null;
    }
    return probeId;
  }

  start(
    host: LivenessProbeHostAdapter,
    options?: { initialTimeoutMs?: number; confirmTimeoutMs?: number }
  ): Promise<HostBridgeConnectionState> {
    const state = host.getConnectionState();
    if (host.isDisposed() || !host.isHandshakeCompleted() || state === 'DISCONNECTED') {
      return Promise.resolve(state);
    }
    if (this.activeInitialProbePromise) {
      return this.activeInitialProbePromise;
    }
    if (state !== 'READY') {
      return Promise.resolve(state);
    }

    const initialTimeoutMs = options?.initialTimeoutMs ?? DEFAULT_INITIAL_PROBE_TIMEOUT_MS;
    const confirmTimeoutMs = options?.confirmTimeoutMs ?? DEFAULT_CONFIRM_PROBE_TIMEOUT_MS;

    host.setConnectionState('PROBING');

    const promise = new Promise<HostBridgeConnectionState>((resolve) => {
      this.resolveInitialProbe = resolve;
    });
    this.activeInitialProbePromise = promise;

    if (!this.sendPing(host)) {
      host.markDisconnected();
      return promise;
    }

    this.initialProbeTimer = setTimeout(() => {
      this.initialProbeTimer = null;
      if (host.isDisposed() || host.getConnectionState() !== 'PROBING') return;

      host.setConnectionState('UNRESPONSIVE');
      this.settleWaiters('UNRESPONSIVE');

      if (!this.sendPing(host)) {
        host.markDisconnected();
        return;
      }

      this.confirmProbeTimer = setTimeout(() => {
        this.confirmProbeTimer = null;
        if (host.isDisposed() || host.getConnectionState() !== 'UNRESPONSIVE') return;
        host.markDisconnected();
      }, confirmTimeoutMs);
    }, initialTimeoutMs);

    return promise;
  }

  waitForSettlement(
    host: LivenessProbeHostAdapter,
    options?: { signal?: AbortSignal }
  ): Promise<HostBridgeConnectionState> {
    if (host.getConnectionState() !== 'PROBING' || !this.activeInitialProbePromise) {
      return Promise.resolve(host.getConnectionState());
    }
    const signal = options?.signal;
    if (signal?.aborted) {
      return Promise.resolve(host.getConnectionState());
    }
    if (!signal) {
      return this.activeInitialProbePromise.then(() => host.getConnectionState());
    }
    return new Promise<HostBridgeConnectionState>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        signal.removeEventListener('abort', onAbort);
        resolve(host.getConnectionState());
      };
      const onAbort = () => {
        finish();
      };
      signal.addEventListener('abort', onAbort, { once: true });
      void this.activeInitialProbePromise!.then(finish);
    });
  }

  handlePong(host: LivenessProbeHostAdapter, probeId: string): boolean {
    const state = host.getConnectionState();
    if (
      !this.pendingProbeIds.has(probeId) ||
      (state !== 'PROBING' && state !== 'UNRESPONSIVE')
    ) {
      return false;
    }
    this.clear();
    host.setConnectionState('READY');
    this.settleWaiters('READY');
    host.onLivenessRecovered?.();
    return true;
  }
}
