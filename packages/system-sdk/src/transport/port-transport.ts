import {
  RPC_DEFAULT_TIMEOUT_MS,
  RPC_MAX_MESSAGE_BYTES,
  RPC_PROTOCOL,
  RPC_VERSION,
  RpcEventEnvelopeSchema,
  RpcHandshakeInitSchema,
  RpcPingMessageSchema,
  RpcResponseErrorEnvelopeSchema,
  RpcResponseOkEnvelopeSchema,
  type RpcEventName,
  type RpcMethod,
} from '@swhi/system-contracts';
import { WorkspaceSdkError } from '../errors.js';
import { resolveTrustedHostOrigins } from './host-origin.js';

export interface RpcTransport {
  request<TResult = unknown>(method: RpcMethod, payload?: unknown, timeoutMs?: number): Promise<TResult>;
  onEvent(event: RpcEventName, handler: (payload: unknown) => void): () => void;
  isConnected(): boolean;
  dispose(): void;
}

export interface PortTransportOptions {
  timeoutMs?: number;
  maxMessageBytes?: number;
}

function estimateByteLength(value: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).length;
  } catch {
    return Infinity;
  }
}

/**
 * Live interactive RPC events that must NEVER be buffered for delayed replay when no
 * subscriber is attached (e.g., an unhandled `spotlight.executeCommand` must fail fast
 * with `HANDLER_NOT_REGISTERED` instead of replaying stale input to a late-bound handler).
 */
const NON_BUFFERED_EVENTS = new Set<RpcEventName>([
  'spotlight.executeCommand',
  'contextMenu.action',
  'contextMenu.dismissLocal',
]);

function createClientConnectionId(): string {
  const bytes = new Uint8Array(8);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `sdk-conn-${Date.now().toString(36)}-${hex}`;
  }
  return `sdk-conn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Creates a protocol-checked RPC transport over an already-transferred MessagePort.
 * Framework-agnostic and usable in both Browser and Node (via MessageChannel).
 */
export function createMessagePortTransport(
  port: MessagePort,
  options: PortTransportOptions = {}
): RpcTransport {
  const defaultTimeoutMs = options.timeoutMs ?? RPC_DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxMessageBytes ?? RPC_MAX_MESSAGE_BYTES;

  let seq = 0;
  let disposed = false;

  const pending = new Map<
    string,
    {
      resolve: (value: unknown) => void;
      reject: (err: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();

  const eventHandlers = new Map<RpcEventName, Set<(payload: unknown) => void>>();
  const bufferedEvents = new Map<RpcEventName, unknown[]>();

  const handleMessage = (event: MessageEvent) => {
    if (disposed) return;
    const raw = event.data;
    if (!raw || typeof raw !== 'object') return;

    // Transport-level liveness ping/pong for Host reload verification (never hits RPC rate limit or event buffers)
    const pingParsed = RpcPingMessageSchema.safeParse(raw);
    if (pingParsed.success) {
      try {
        port.postMessage({
          protocol: RPC_PROTOCOL,
          version: RPC_VERSION,
          kind: 'pong',
          probeId: pingParsed.data.probeId,
        });
      } catch {
        // Ignore posting to closed port
      }
      return;
    }

    const okParsed = RpcResponseOkEnvelopeSchema.safeParse(raw);
    if (okParsed.success) {
      const entry = pending.get(okParsed.data.requestId);
      if (entry) {
        clearTimeout(entry.timer);
        pending.delete(okParsed.data.requestId);
        entry.resolve(okParsed.data.result);
      }
      return;
    }

    const errParsed = RpcResponseErrorEnvelopeSchema.safeParse(raw);
    if (errParsed.success) {
      const entry = pending.get(errParsed.data.requestId);
      if (entry) {
        clearTimeout(entry.timer);
        pending.delete(errParsed.data.requestId);
        entry.reject(
          new WorkspaceSdkError(errParsed.data.error.code, errParsed.data.error.message)
        );
      }
      return;
    }

    const evtParsed = RpcEventEnvelopeSchema.safeParse(raw);
    if (evtParsed.success) {
      const handlers = eventHandlers.get(evtParsed.data.event);
      if (!handlers || handlers.size === 0) {
        if (NON_BUFFERED_EVENTS.has(evtParsed.data.event)) {
          return;
        }
        // Buffer up to 5 events per type until a subscriber attaches (e.g. initial openRoute)
        const q = bufferedEvents.get(evtParsed.data.event) ?? [];
        if (q.length < 5) {
          q.push(evtParsed.data.payload);
          bufferedEvents.set(evtParsed.data.event, q);
        }
        return;
      }
      for (const fn of Array.from(handlers)) {
        try {
          fn(evtParsed.data.payload);
        } catch {
          // Isolate subscriber exceptions
        }
      }
    }
  };

  port.onmessage = handleMessage;
  port.start?.();

  return {
    request<TResult = unknown>(
      method: RpcMethod,
      payload?: unknown,
      timeoutMs?: number
    ): Promise<TResult> {
      if (disposed) {
        return Promise.reject(new WorkspaceSdkError('DISCONNECTED', 'Workspace SDK client is disposed'));
      }

      const effectiveTimeoutMs =
        typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0
          ? timeoutMs
          : defaultTimeoutMs;

      seq += 1;
      const requestId = `sdk-${Date.now().toString(36)}-${seq}`;
      const envelope = {
        protocol: RPC_PROTOCOL,
        version: RPC_VERSION,
        kind: 'request' as const,
        requestId,
        method,
        ...(payload !== undefined ? { payload } : {}),
      };

      if (estimateByteLength(envelope) > maxBytes) {
        return Promise.reject(
          new WorkspaceSdkError(
            'PAYLOAD_TOO_LARGE',
            `RPC message exceeds maximum allowed size (${maxBytes} bytes)`
          )
        );
      }

      return new Promise<TResult>((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(requestId);
          reject(
            new WorkspaceSdkError(
              'TIMEOUT',
              `RPC request "${method}" timed out after ${effectiveTimeoutMs}ms`
            )
          );
        }, effectiveTimeoutMs);

        pending.set(requestId, {
          resolve: resolve as (v: unknown) => void,
          reject,
          timer,
        });

        try {
          port.postMessage(envelope);
        } catch (err) {
          clearTimeout(timer);
          pending.delete(requestId);
          reject(
            new WorkspaceSdkError(
              'DISCONNECTED',
              err instanceof Error ? err.message : 'Failed to post RPC message'
            )
          );
        }
      });
    },

    onEvent(event, handler) {
      let set = eventHandlers.get(event);
      if (!set) {
        set = new Set();
        eventHandlers.set(event, set);
      }
      set.add(handler);

      // Flush buffered events for this event name
      const queued = bufferedEvents.get(event);
      if (queued && queued.length > 0) {
        bufferedEvents.delete(event);
        for (const payload of queued) {
          try {
            handler(payload);
          } catch {
            // Isolate
          }
        }
      }

      return () => {
        set?.delete(handler);
      };
    },

    isConnected() {
      return !disposed;
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      for (const [, entry] of pending.entries()) {
        clearTimeout(entry.timer);
        entry.reject(new WorkspaceSdkError('DISCONNECTED', 'Workspace SDK client disconnected'));
      }
      pending.clear();
      eventHandlers.clear();
      bufferedEvents.clear();
      port.onmessage = null;
      try {
        port.close();
      } catch {
        // Ignore
      }
    },
  };
}

export interface IframeHandshakeOptions extends PortTransportOptions {
  allowedHostOrigins?: readonly string[];
  handshakeTimeoutMs?: number;
  signal?: AbortSignal;
}

/**
 * Browser iframe adapter: waits for Host's MessageChannel handshake:init from window.parent,
 * enforces default-deny exact Host origin & protocol version, sends handshake:ack over the
 * dedicated MessagePort, and returns a live RpcTransport. Never uses wildcard `'*'` targetOrigin.
 */
export function connectIframePortTransport(
  options: IframeHandshakeOptions = {}
): Promise<RpcTransport> {
  if (typeof window === 'undefined' || !window.parent || window.parent === window) {
    return Promise.reject(
      new WorkspaceSdkError(
        'NOT_SUPPORTED',
        'Workspace SDK must run inside a SWHI System Application Host iframe'
      )
    );
  }

  if (options.signal?.aborted) {
    return Promise.reject(new WorkspaceSdkError('DISCONNECTED', 'Handshake aborted'));
  }

  const trustedHostOrigins = resolveTrustedHostOrigins(options.allowedHostOrigins);
  if (trustedHostOrigins.length === 0) {
    return Promise.reject(
      new WorkspaceSdkError(
        'UNAUTHORIZED',
        'Refusing iframe handshake: no valid trusted SWHI Host origin could be verified'
      )
    );
  }

  const handshakeTimeoutMs = options.handshakeTimeoutMs ?? options.timeoutMs ?? RPC_DEFAULT_TIMEOUT_MS;

  return new Promise<RpcTransport>((resolve, reject) => {
    let settled = false;
    const clientConnectionId = createClientConnectionId();

    const cleanup = () => {
      window.removeEventListener('message', onWindowMessage);
      options.signal?.removeEventListener('abort', onAbort);
      clearTimeout(timer);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new WorkspaceSdkError('DISCONNECTED', 'Handshake aborted'));
    };

    options.signal?.addEventListener('abort', onAbort, { once: true });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new WorkspaceSdkError(
          'TIMEOUT',
          `Timed out waiting for Host handshake after ${handshakeTimeoutMs}ms`
        )
      );
    }, handshakeTimeoutMs);

    const onWindowMessage = (event: MessageEvent) => {
      if (settled) return;
      if (event.source !== window.parent) return;
      if (!trustedHostOrigins.includes(event.origin)) {
        return;
      }

      const parsed = RpcHandshakeInitSchema.safeParse(event.data);
      if (!parsed.success) return;
      if (
        parsed.data.clientConnectionId !== undefined &&
        parsed.data.clientConnectionId !== clientConnectionId
      ) {
        return;
      }

      const port = event.ports?.[0];
      if (!port) return;

      if (parsed.data.version !== RPC_VERSION) {
        port.postMessage({
          protocol: RPC_PROTOCOL,
          version: RPC_VERSION,
          kind: 'handshake:ack',
          nonce: parsed.data.nonce,
          ok: false,
          error: {
            code: 'UNSUPPORTED_VERSION',
            message: `SDK supports protocol v${RPC_VERSION}, received v${parsed.data.version}`,
          },
        });
        port.close();
        return;
      }

      settled = true;
      cleanup();

      const transport = createMessagePortTransport(port, options);
      port.postMessage({
        protocol: RPC_PROTOCOL,
        version: RPC_VERSION,
        kind: 'handshake:ack',
        nonce: parsed.data.nonce,
        ok: true,
        supportsLivenessPing: true,
      });

      resolve(transport);
    };

    window.addEventListener('message', onWindowMessage);

    // Notify parent Host using exact trusted targetOrigin(s) only (never '*').
    // Prefer a verified referrer match first; otherwise notify each candidate trusted Shell origin.
    let readyTargets = trustedHostOrigins;
    if (typeof document !== 'undefined' && document.referrer) {
      try {
        const refOrigin = new URL(document.referrer).origin;
        if (refOrigin !== window.location?.origin && trustedHostOrigins.includes(refOrigin)) {
          readyTargets = [refOrigin];
        }
      } catch {
        // Keep full trustedHostOrigins candidate set
      }
    }
    // Defer handshake:ready by one microtask so synchronous mount->abort->remount cycles
    // (e.g., React 18 StrictMode with AbortSignal) never emit a stale handshake:ready.
    queueMicrotask(() => {
      if (settled || options.signal?.aborted) return;
      const readyEnvelope = {
        protocol: RPC_PROTOCOL,
        version: RPC_VERSION,
        kind: 'handshake:ready',
        clientConnectionId,
      };
      for (const targetOrigin of readyTargets) {
        window.parent.postMessage(readyEnvelope, targetOrigin);
      }
    });
  });
}
