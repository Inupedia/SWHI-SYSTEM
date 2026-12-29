import { randomUUID } from 'node:crypto';
import type {
  AppId,
  PlatformEventScope,
  SyncInvalidationEvent,
  SyncTopic,
} from '@swhi/system-contracts';
import pg, { type Pool } from 'pg';

export const PG_PLATFORM_EVENTS_CHANNEL = 'swhi_platform_events';

export type PlatformSessionLifecycleSignal = {
  userId: string;
  familyId?: string;
  sessionId?: string;
  action: 'locked' | 'expired';
  reason?: string;
};

export type PlatformBusEnvelope =
  | {
      kind: 'sync';
      scope: PlatformEventScope;
      event: SyncInvalidationEvent;
    }
  | {
      kind: 'session';
      signal: PlatformSessionLifecycleSignal;
    };

type PgNotifyWirePayload =
  | {
      kind: 'sync';
      instanceId: string;
      scope: PlatformEventScope;
      event: SyncInvalidationEvent;
    }
  | {
      kind: 'session';
      instanceId: string;
      signal: PlatformSessionLifecycleSignal;
    };

type Listener = (envelope: PlatformBusEnvelope) => void;

const MAX_SEEN_EVENT_IDS = 1_500;
const USER_BATCH_CHUNK_SIZE = 80;

/**
 * Multi-instance platform invalidation & session signal bus backed by PostgreSQL `LISTEN / NOTIFY`.
 * Construction performs ZERO database calls so offline OpenAPI extraction (`export-openapi.mjs`)
 * runs cleanly against a fail-closed Pool stub.
 */
export class PlatformEventBus {
  readonly instanceId = randomUUID();
  private readonly listeners = new Set<Listener>();
  private readonly seenEventIds = new Set<string>();
  private listenClient: pg.Client | null = null;
  private bridgeStarted = false;
  private droppedPeerNotifications = 0;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(
    private readonly pool?: Pool,
    private readonly onWarn?: (message: string, meta: Record<string, unknown>) => void
  ) {}

  getDiagnostics(): { bridgeStarted: boolean; bridgeConnected: boolean; droppedPeerNotifications: number } {
    return {
      bridgeStarted: this.bridgeStarted,
      bridgeConnected: this.listenClient !== null,
      droppedPeerNotifications: this.droppedPeerNotifications,
    };
  }

  private rememberEventId(key: string): boolean {
    if (this.seenEventIds.has(key)) return false;
    this.seenEventIds.add(key);
    if (this.seenEventIds.size > MAX_SEEN_EVENT_IDS) {
      const oldest = this.seenEventIds.values().next().value;
      if (oldest !== undefined) {
        this.seenEventIds.delete(oldest);
      }
    }
    return true;
  }

  private emitLocal(envelope: PlatformBusEnvelope): void {
    for (const listener of Array.from(this.listeners)) {
      try {
        listener(envelope);
      } catch {
        // Isolate subscriber callback errors
      }
    }
  }

  publishSync(params: {
    topic: SyncTopic;
    scope: PlatformEventScope;
    sourceAppId?: AppId;
    resourceId?: string;
    projectId?: string;
    eventId?: string;
  }): SyncInvalidationEvent {
    const allowResourceMetadata = params.scope.kind === 'users';
    const event: SyncInvalidationEvent = {
      eventId: params.eventId ?? randomUUID(),
      topic: params.topic,
      ...(params.sourceAppId ? { sourceAppId: params.sourceAppId } : {}),
      ...(allowResourceMetadata && params.resourceId ? { resourceId: params.resourceId } : {}),
      ...(allowResourceMetadata && params.projectId ? { projectId: params.projectId } : {}),
      occurredAt: new Date().toISOString(),
    };

    if (this.rememberEventId(event.eventId)) {
      this.emitLocal({ kind: 'sync', scope: params.scope, event });
    }
    this.notifyPeersSync(params.scope, event);
    return event;
  }

  publishSessionSignal(signal: PlatformSessionLifecycleSignal): void {
    this.emitLocal({ kind: 'session', signal });
    this.notifyPeerRaw({
      kind: 'session',
      instanceId: this.instanceId,
      signal,
    });
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private recordPeerDrop(reason: string, meta: Record<string, unknown> = {}): void {
    this.droppedPeerNotifications += 1;
    this.onWarn?.(`PlatformEventBus dropped cross-instance PG notification (${reason})`, {
      reason,
      droppedPeerNotifications: this.droppedPeerNotifications,
      ...meta,
    });
  }

  private notifyPeersSync(scope: PlatformEventScope, event: SyncInvalidationEvent): void {
    if (!this.pool) return;
    if (!this.listenClient) {
      if (this.bridgeStarted) {
        this.recordPeerDrop('listen_bridge_disconnected', { topic: event.topic });
      }
      return;
    }
    if (scope.kind === 'users' && scope.userIds.length > USER_BATCH_CHUNK_SIZE) {
      for (let i = 0; i < scope.userIds.length; i += USER_BATCH_CHUNK_SIZE) {
        const chunk = scope.userIds.slice(i, i + USER_BATCH_CHUNK_SIZE);
        this.notifyPeerRaw({
          kind: 'sync',
          instanceId: this.instanceId,
          scope: {
            kind: 'users',
            userIds: chunk,
            ...(scope.appId ? { appId: scope.appId } : {}),
          },
          event,
        });
      }
      return;
    }
    this.notifyPeerRaw({
      kind: 'sync',
      instanceId: this.instanceId,
      scope,
      event,
    });
  }

  private notifyPeerRaw(payload: PgNotifyWirePayload): void {
    if (!this.pool) return;
    if (!this.listenClient) {
      if (this.bridgeStarted) {
        this.recordPeerDrop('listen_bridge_disconnected', { kind: payload.kind });
      }
      return;
    }
    const raw = JSON.stringify(payload);
    const bytes = Buffer.byteLength(raw, 'utf8');
    if (bytes > 7_500) {
      this.recordPeerDrop('payload_too_large', { kind: payload.kind, bytes });
      return;
    }
    void this.pool
      .query('SELECT pg_notify($1, $2)', [PG_PLATFORM_EVENTS_CHANNEL, raw])
      .catch((err: unknown) => {
        this.recordPeerDrop('pg_notify_failed', {
          kind: payload.kind,
          error: err instanceof Error ? err.message : 'query_failed',
        });
      });
  }

  async startPgBridge(databaseUrl: string): Promise<void> {
    this.bridgeStarted = true;
    if (this.stopped || this.listenClient) return;
    const client = new pg.Client({ connectionString: databaseUrl });
    client.on('notification', (msg) => {
      if (msg.channel !== PG_PLATFORM_EVENTS_CHANNEL || !msg.payload) return;
      try {
        const parsed = JSON.parse(msg.payload) as PgNotifyWirePayload;
        if (!parsed || parsed.instanceId === this.instanceId) return;
        if (parsed.kind === 'sync') {
          const dedupKey =
            parsed.scope.kind === 'users'
              ? `${parsed.event.eventId}:${parsed.scope.userIds[0] ?? ''}`
              : parsed.event.eventId;
          if (!this.rememberEventId(dedupKey)) return;
          this.emitLocal({ kind: 'sync', scope: parsed.scope, event: parsed.event });
        } else if (parsed.kind === 'session') {
          this.emitLocal({ kind: 'session', signal: parsed.signal });
        }
      } catch {
        // Ignore malformed pg_notify payload
      }
    });
    client.on('error', () => {
      this.cleanupListenClient();
      this.scheduleReconnect(databaseUrl);
    });
    client.on('end', () => {
      this.cleanupListenClient();
      this.scheduleReconnect(databaseUrl);
    });

    try {
      await client.connect();
      if (this.stopped) {
        await client.end().catch(() => {});
        return;
      }
      await client.query(`LISTEN ${PG_PLATFORM_EVENTS_CHANNEL}`);
      this.listenClient = client;
    } catch {
      await client.end().catch(() => {});
      this.scheduleReconnect(databaseUrl);
    }
  }

  private scheduleReconnect(databaseUrl: string): void {
    if (this.stopped || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.startPgBridge(databaseUrl);
    }, 3_000).unref();
  }

  private cleanupListenClient(): void {
    const current = this.listenClient;
    this.listenClient = null;
    if (current) {
      void current.end().catch(() => {});
    }
  }

  async close(): Promise<void> {
    this.stopped = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const current = this.listenClient;
    this.listenClient = null;
    if (current) {
      await current.end().catch(() => {});
    }
    this.listeners.clear();
  }
}
