import { randomUUID } from 'node:crypto';
import type {
  AgentStatusEvent,
  ConversationPatchSummary,
  ConversationReadEvent,
  DraftUpdatedEvent,
  MessageDeltaEvent,
  MessageItem,
  TypingUpdatedEvent,
} from '@swhi/system-contracts';
import pg, { type Pool } from 'pg';

export const PG_MESSAGE_EVENTS_CHANNEL = 'swhi_message_events';

export type MessageStreamEvent =
  | {
      type: 'message.created' | 'message.updated';
      conversationId: string;
      message: MessageItem;
      summary?: ConversationPatchSummary;
    }
  | {
      type: 'message.task_linked';
      conversationId: string;
      messageId: string;
      linkedTaskId: string;
    }
  | {
      type: 'conversation.updated';
      conversationId: string;
      title?: string;
      announcement?: string | null;
      announcementUpdatedAt?: string | null;
    }
  | {
      type: 'member.added' | 'member.removed';
      conversationId: string;
      userId: string;
    }
  | TypingUpdatedEvent
  | ConversationReadEvent
  | DraftUpdatedEvent
  | MessageDeltaEvent
  | AgentStatusEvent;

export interface MessageStreamEnvelope {
  event: MessageStreamEvent;
  outboxSeq?: number;
}

type Listener = (envelope: MessageStreamEnvelope) => void;

type PgNotifyWirePayload =
  | { kind: 'outbox'; seq: number; instanceId: string }
  | { kind: 'ephemeral'; instanceId: string; event: MessageStreamEvent };

export interface ReplayOutboxResult {
  fullSyncRequired: boolean;
  envelopes: MessageStreamEnvelope[];
  latestSeq: number;
}

const MAX_SEEN_CACHE = 2_000;
const DEFAULT_REPLAY_WINDOW = 200;

/**
 * Multi-instance realtime event bus backed by PostgreSQL Transactional Outbox + `LISTEN / NOTIFY`.
 * - Durable events carry `outboxSeq` (emitted as SSE `id:`) and can be replayed via `Last-Event-ID`.
 * - Ephemeral events (`typing.updated`, `conversation.read`, `message.delta`, `agent.status`)
 *   bypass DB storage and fan out across instances over `pg_notify`.
 * - Zero DB queries during construction; PG listener starts only when `startPgBridge()` is called.
 */
export class MessageEventBus {
  readonly instanceId = randomUUID();
  private readonly listeners = new Set<Listener>();
  private readonly seenSeqs = new Set<number>();
  private lastRelayedSeq = 0;
  private initializedCursor = false;
  private relaying = false;
  private listenClient: pg.Client | null = null;
  private fallbackTimer: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(private readonly pool?: Pool) {}

  private rememberSeq(seq: number): void {
    this.seenSeqs.add(seq);
    if (seq > this.lastRelayedSeq) {
      this.lastRelayedSeq = seq;
    }
    if (this.seenSeqs.size > MAX_SEEN_CACHE) {
      const oldest = this.seenSeqs.values().next().value;
      if (oldest !== undefined) this.seenSeqs.delete(oldest);
    }
  }

  private emitLocal(envelope: MessageStreamEnvelope): void {
    for (const listener of Array.from(this.listeners)) {
      try {
        listener(envelope);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  /**
   * Publishes a durable (or legacy unit-test) event locally and notifies peer instances via PG `NOTIFY`.
   */
  publish(event: MessageStreamEvent, outboxSeq?: number): void {
    if (outboxSeq !== undefined && outboxSeq > 0) {
      if (this.seenSeqs.has(outboxSeq)) return;
      this.rememberSeq(outboxSeq);
      this.notifyPeerInstances({ kind: 'outbox', seq: outboxSeq, instanceId: this.instanceId });
    }
    this.emitLocal({ event, ...(outboxSeq !== undefined && outboxSeq > 0 ? { outboxSeq } : {}) });
  }

  /**
   * Publishes a transient non-persisted event (`typing.updated`, `conversation.read`, etc.)
   * locally and broadcasts it across instances over `pg_notify`.
   */
  publishEphemeral(event: MessageStreamEvent): void {
    this.emitLocal({ event });
    this.notifyPeerInstances({ kind: 'ephemeral', instanceId: this.instanceId, event });
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyPeerInstances(payload: PgNotifyWirePayload): void {
    if (!this.pool || !this.listenClient) return;
    const raw = JSON.stringify(payload);
    if (Buffer.byteLength(raw, 'utf8') > 7_500) return;
    void this.pool
      .query('SELECT pg_notify($1, $2)', [PG_MESSAGE_EVENTS_CHANNEL, raw])
      .catch(() => {});
  }

  /**
   * Pulls any committed outbox rows > `lastRelayedSeq` that originated on peer instances.
   */
  async pollPeerOutboxOnce(): Promise<number> {
    if (!this.pool || this.relaying) return 0;
    this.relaying = true;
    try {
      if (!this.initializedCursor) {
        const maxRes = await this.pool.query<{ max_seq: string }>(
          'SELECT COALESCE(max(seq), 0)::text AS max_seq FROM msg_event_outbox'
        );
        this.lastRelayedSeq = Math.max(
          this.lastRelayedSeq,
          Number(maxRes.rows[0]?.max_seq ?? 0)
        );
        this.initializedCursor = true;
      }

      const res = await this.pool.query<{ seq: string | number; stream_event: MessageStreamEvent | null }>(
        `SELECT seq, stream_event
         FROM msg_event_outbox
         WHERE seq > $1 AND stream_event IS NOT NULL
         ORDER BY seq ASC
         LIMIT 200`,
        [this.lastRelayedSeq]
      );

      let relayed = 0;
      for (const row of res.rows) {
        const seq = Number(row.seq);
        if (seq > this.lastRelayedSeq) this.lastRelayedSeq = seq;
        if (this.seenSeqs.has(seq) || !row.stream_event) continue;
        this.rememberSeq(seq);
        this.emitLocal({ event: row.stream_event, outboxSeq: seq });
        relayed += 1;
      }
      return relayed;
    } finally {
      this.relaying = false;
    }
  }

  /**
   * Handles a parsed `LISTEN swhi_message_events` notification payload from PostgreSQL.
   */
  async handlePgNotification(rawPayload: string | undefined): Promise<void> {
    if (!rawPayload) return;
    let parsed: PgNotifyWirePayload;
    try {
      parsed = JSON.parse(rawPayload) as PgNotifyWirePayload;
    } catch {
      return;
    }
    if (parsed.kind === 'ephemeral') {
      if (parsed.instanceId !== this.instanceId && parsed.event) {
        this.emitLocal({ event: parsed.event });
      }
      return;
    }
    if (parsed.kind === 'outbox' && parsed.instanceId !== this.instanceId) {
      await this.pollPeerOutboxOnce();
    }
  }

  async getLatestOutboxSeq(): Promise<number> {
    if (!this.pool) return 0;
    try {
      const res = await this.pool.query<{ max_seq: string }>(
        'SELECT COALESCE(max(seq), 0)::text AS max_seq FROM msg_event_outbox'
      );
      return Number(res.rows[0]?.max_seq ?? 0);
    } catch {
      return 0;
    }
  }

  /**
   * Replays missed durable events since `afterSeq` for an authenticated user reconnecting with `Last-Event-ID`.
   */
  async replaySince(params: {
    afterSeq: number;
    userId: string;
    allowedConversationIds: ReadonlySet<string>;
    maxReplay?: number;
  }): Promise<ReplayOutboxResult> {
    const maxReplay = params.maxReplay ?? DEFAULT_REPLAY_WINDOW;
    if (!this.pool || params.afterSeq < 0) {
      return { fullSyncRequired: true, envelopes: [], latestSeq: 0 };
    }
    try {
      const latestSeq = await this.getLatestOutboxSeq();
      if (params.afterSeq > latestSeq) {
        // Outbox sequence reset or invalid future cursor -> instruct client to full-sync
        return { fullSyncRequired: true, envelopes: [], latestSeq };
      }
      if (params.afterSeq === latestSeq) {
        return { fullSyncRequired: false, envelopes: [], latestSeq };
      }

      const convList = Array.from(params.allowedConversationIds);
      const res = await this.pool.query<{
        seq: string | number;
        stream_event: MessageStreamEvent;
      }>(
        `SELECT seq, stream_event
         FROM msg_event_outbox
         WHERE seq > $1
           AND stream_event IS NOT NULL
           AND (
             conversation_id = ANY($2::uuid[])
             OR (stream_event->>'userId') = $3
           )
         ORDER BY seq ASC
         LIMIT $4`,
        [params.afterSeq, convList, params.userId, maxReplay + 1]
      );

      if (res.rows.length > maxReplay) {
        return { fullSyncRequired: true, envelopes: [], latestSeq };
      }

      return {
        fullSyncRequired: false,
        latestSeq,
        envelopes: res.rows.map((r) => ({
          outboxSeq: Number(r.seq),
          event: r.stream_event,
        })),
      };
    } catch {
      return { fullSyncRequired: true, envelopes: [], latestSeq: 0 };
    }
  }

  /**
   * Connects a dedicated `LISTEN swhi_message_events` client for multi-instance fan-out.
   */
  async startPgBridge(databaseUrl: string, onWarn?: (err: unknown) => void): Promise<void> {
    if (this.listenClient || this.stopped) return;
    const client = new pg.Client({
      connectionString: databaseUrl,
      application_name: '@swhi/message-api:listener',
    });
    client.on('error', (err) => {
      onWarn?.(err);
    });
    client.on('notification', (msg) => {
      if (msg.channel === PG_MESSAGE_EVENTS_CHANNEL) {
        void this.handlePgNotification(msg.payload).catch((err) => onWarn?.(err));
      }
    });

    await client.connect();
    this.listenClient = client;
    await this.pollPeerOutboxOnce();
    await client.query(`LISTEN ${PG_MESSAGE_EVENTS_CHANNEL}`);

    // Safety catch-up sweep every 10s in case a NOTIFY arrived during transient network jitter
    this.fallbackTimer = setInterval(() => {
      void this.pollPeerOutboxOnce().catch((err) => onWarn?.(err));
    }, 10_000).unref();
  }

  async close(): Promise<void> {
    this.stopped = true;
    if (this.fallbackTimer) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    const client = this.listenClient;
    this.listenClient = null;
    if (client) {
      await client.end().catch(() => {});
    }
  }
}
