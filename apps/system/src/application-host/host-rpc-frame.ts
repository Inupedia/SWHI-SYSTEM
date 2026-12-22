import {
  RPC_MAX_MESSAGE_BYTES,
  RPC_PROTOCOL,
  RPC_VERSION,
  RpcHandshakeAckSchema,
  RpcRequestEnvelopeSchema,
  SafeRelativeRouteSchema,
  type AppCapability,
  type RpcErrorCode,
  type RpcEventName,
  type RpcMethod,
} from '@swhi/system-contracts';
import {
  METHOD_REQUIRED_CAPABILITY,
  type HostBridgeConnectionState,
} from './host-rpc-types';

export function generateNonce(): string {
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function estimateRpcBytes(value: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).length;
  } catch {
    return Infinity;
  }
}

export type RpcFrameValidationResult =
  | {
      ok: true;
      requestId: string;
      method: RpcMethod;
      payload: unknown;
    }
  | {
      ok: false;
      requestId?: string;
      code: RpcErrorCode;
      message: string;
    };

/**
 * Pure security validation pipeline for incoming post-handshake RPC request frames:
 * lock-screen freeze, handshake state, 64 KiB cap, protocol version, Zod envelope,
 * sliding-window rate limit, and default-deny capability intersection.
 */
export function validateRpcRequestFrame(input: {
  raw: unknown;
  rawRequestId?: string;
  rawProtocol?: string;
  rawVersion?: number;
  frozen: boolean;
  handshakeCompleted: boolean;
  appId: string;
  grantedCaps: ReadonlySet<AppCapability>;
  checkRateLimit: () => boolean;
}): RpcFrameValidationResult {
  if (input.frozen) {
    return {
      ok: false,
      requestId: input.rawRequestId,
      code: 'UNAUTHORIZED',
      message: 'Session is locked; RPC is temporarily frozen',
    };
  }
  if (!input.handshakeCompleted) {
    return {
      ok: false,
      requestId: input.rawRequestId,
      code: 'UNAUTHORIZED',
      message: 'RPC handshake not completed',
    };
  }
  if (estimateRpcBytes(input.raw) > RPC_MAX_MESSAGE_BYTES) {
    return {
      ok: false,
      requestId: input.rawRequestId,
      code: 'PAYLOAD_TOO_LARGE',
      message: `RPC payload exceeds ${RPC_MAX_MESSAGE_BYTES} bytes`,
    };
  }
  if (input.rawProtocol === RPC_PROTOCOL && input.rawVersion !== RPC_VERSION) {
    return {
      ok: false,
      requestId: input.rawRequestId,
      code: 'UNSUPPORTED_VERSION',
      message: `Protocol version ${String(input.rawVersion)} is not supported`,
    };
  }

  const reqParsed = RpcRequestEnvelopeSchema.safeParse(input.raw);
  if (!reqParsed.success) {
    return {
      ok: false,
      requestId: input.rawRequestId,
      code: 'INVALID_ARGUMENT',
      message: 'Malformed RPC request envelope',
    };
  }

  const { requestId, method, payload } = reqParsed.data;
  if (!input.checkRateLimit()) {
    return {
      ok: false,
      requestId,
      code: 'RATE_LIMITED',
      message: 'Too many RPC requests from app window',
    };
  }

  const requiredCap = METHOD_REQUIRED_CAPABILITY[method];
  if (requiredCap && !input.grantedCaps.has(requiredCap)) {
    return {
      ok: false,
      requestId,
      code: 'CAPABILITY_DENIED',
      message: `Capability "${requiredCap}" is not granted to app "${input.appId}"`,
    };
  }

  return { ok: true, requestId, method, payload };
}

export type HandshakeAckOutcome =
  | { ok: true; supportsLivenessPing: boolean }
  | { ok: false; code: RpcErrorCode; message: string };

export function validateHandshakeAckFrame(raw: unknown, expectedNonce: string): HandshakeAckOutcome {
  const ackParsed = RpcHandshakeAckSchema.safeParse(raw);
  if (!ackParsed.success || ackParsed.data.nonce !== expectedNonce) {
    return { ok: false, code: 'UNAUTHORIZED', message: '无效的握手凭证（nonce/协议不匹配）' };
  }
  if (!ackParsed.data.ok) {
    return {
      ok: false,
      code: ackParsed.data.error?.code ?? 'UNSUPPORTED_VERSION',
      message: ackParsed.data.error?.message ?? 'SDK 握手被应用拒绝',
    };
  }
  return { ok: true, supportsLivenessPing: ackParsed.data.supportsLivenessPing === true };
}

export type OutboundEventDecision =
  | { action: 'drop' }
  | { action: 'queue_route'; route: string }
  | { action: 'send' };

export function resolveOutboundEventDecision(input: {
  event: RpcEventName;
  payload: unknown;
  connectionState: HostBridgeConnectionState;
  handshakeCompleted: boolean;
  readyReceived: boolean;
  hasChannel: boolean;
  allowUnverified?: boolean;
}): OutboundEventDecision {
  if (input.event === 'navigation.openRoute') {
    const route = (input.payload as { route?: string })?.route;
    if (!route || !SafeRelativeRouteSchema.safeParse(route).success) {
      return { action: 'drop' };
    }
    if (input.connectionState === 'STARTING') {
      return { action: 'queue_route', route };
    }
    if (input.connectionState === 'UNVERIFIED') {
      if (!input.allowUnverified || !input.hasChannel || !input.handshakeCompleted) {
        return { action: 'drop' };
      }
    } else if (input.connectionState !== 'READY') {
      return { action: 'drop' };
    }
    if (!input.readyReceived) {
      return { action: 'queue_route', route };
    }
  } else if (
    input.connectionState === 'DISCONNECTED' ||
    input.connectionState === 'DISPOSED' ||
    input.connectionState === 'STARTING'
  ) {
    return { action: 'drop' };
  }
  return input.handshakeCompleted && input.hasChannel ? { action: 'send' } : { action: 'drop' };
}

export function consumeRpcRateWindow(
  timestamps: number[],
  maxPerWindow: number,
  windowMs = 10_000,
  now = Date.now()
): boolean {
  const cutoff = now - windowMs;
  while (timestamps.length > 0 && timestamps[0]! < cutoff) {
    timestamps.shift();
  }
  if (timestamps.length >= maxPerWindow) return false;
  timestamps.push(now);
  return true;
}

export function closeChannelPort(channel: MessageChannel | null): void {
  if (!channel) return;
  channel.port1.onmessage = null;
  try {
    channel.port1.close();
  } catch {
    // Ignore close errors on already-closed port
  }
}
