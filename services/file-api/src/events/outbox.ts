import type { BusinessEvent, StandardBusinessEventType } from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import type { FileQueries } from '../auth/scope.js';
import {
  InMemoryFileEventBus,
  type FileEventBus,
  type NodeChangedEvent,
  type NodeChangedVisibility,
  type NodeEventListener,
} from './node-events.js';

export type FileOutboxEventType =
  | 'node.changed'
  | 'version.published'
  | 'submission.held'
  | 'submission.confirmed'
  | 'submission.released'
  | 'dependency.upstream_changed'
  | 'lock.acquired'
  | 'lock.renewed'
  | 'lock.checked_in'
  | 'lock.released'
  | 'acl.updated';

export interface OutboxEventInput {
  eventType: FileOutboxEventType;
  locationId: string;
  parentId?: string | null;
  nodeId?: string | null;
  versionId?: string | null;
  action: string;
  actorUserId?: string | null;
  visibility?: NodeChangedVisibility;
  payload?: Record<string, unknown>;
}

export interface OutboxRecordRow {
  seq: string | number;
  event_id: string;
  event_type: FileOutboxEventType;
  location_id: string;
  parent_id: string | null;
  node_id: string | null;
  version_id: string | null;
  action: string;
  actor_user_id: string | null;
  visibility: NodeChangedVisibility | null;
  payload: Record<string, unknown> | null;
  created_at: Date;
  dispatched_at: Date | null;
}

export interface OutboxEventDto {
  seq: number;
  eventId: string;
  eventType: FileOutboxEventType;
  locationId: string;
  parentId: string | null;
  nodeId: string | null;
  versionId: string | null;
  action: string;
  actorUserId: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
}

export function mapOutboxRecord(row: OutboxRecordRow): OutboxEventDto {
  return {
    seq: Number(row.seq),
    eventId: row.event_id,
    eventType: row.event_type,
    locationId: row.location_id,
    parentId: row.parent_id,
    nodeId: row.node_id,
    versionId: row.version_id,
    action: row.action,
    actorUserId: row.actor_user_id,
    payload: row.payload && typeof row.payload === 'object' ? row.payload : {},
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

const FILE_OUTBOX_TO_BUSINESS_EVENT_TYPE: Record<FileOutboxEventType, StandardBusinessEventType> = {
  'node.changed': 'file.node.changed',
  'version.published': 'file.version.created',
  'submission.held': 'file.submission.held',
  'submission.confirmed': 'file.submission.committed',
  'submission.released': 'file.submission.released',
  'dependency.upstream_changed': 'file.dependency.upstream_changed',
  'lock.acquired': 'file.lock.acquired',
  'lock.renewed': 'file.lock.renewed',
  'lock.checked_in': 'file.lock.checked_in',
  'lock.released': 'file.lock.released',
  'acl.updated': 'file.acl.updated',
};

/**
 * Projects a durable `fs_event_outbox` record into the platform-wide `BusinessEvent` envelope
 * so downstream consumers (Message, Production Management, Collaboration, AI Agents) can
 * consume file events through one canonical schema.
 */
export function outboxRowToBusinessEvent(row: OutboxRecordRow): BusinessEvent {
  const payload = row.payload && typeof row.payload === 'object' ? row.payload : {};
  const projectId =
    typeof payload.projectId === 'string' && payload.projectId.trim().length > 0
      ? payload.projectId.trim()
      : undefined;
  const correlationId =
    typeof payload.correlationId === 'string' && payload.correlationId.trim().length > 0
      ? payload.correlationId.trim()
      : undefined;

  return {
    v: 1,
    id: row.event_id,
    type: FILE_OUTBOX_TO_BUSINESS_EVENT_TYPE[row.event_type],
    source: 'system.files',
    occurredAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString(),
    actorId: row.actor_user_id ?? 'system',
    ...(projectId ? { projectId } : {}),
    resource: {
      v: 1,
      type: 'file',
      id: row.node_id ?? row.location_id,
      provider: 'system.files',
      ...(projectId ? { projectId } : {}),
      ...(row.version_id ? { versionId: row.version_id } : {}),
    },
    payload: {
      ...payload,
      locationId: row.location_id,
      ...(row.parent_id ? { parentId: row.parent_id } : {}),
      action: row.action,
    },
    ...(correlationId ? { correlationId } : {}),
    seq: Number(row.seq),
  };
}

export function outboxRowToNodeChangedEvent(row: OutboxRecordRow): NodeChangedEvent | null {
  if (!row.node_id) return null;
  const visibility: NodeChangedVisibility = row.visibility ?? {
    locationCategory: 'project',
    ownerUserId: null,
    ownerLogin: null,
  };
  return {
    type: 'node.changed',
    seq: Number(row.seq),
    eventId: row.event_id,
    locationId: row.location_id,
    parentId: row.parent_id,
    nodeId: row.node_id,
    action: row.action,
    at: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    visibility,
  };
}

/**
 * Inserts a durable event into `fs_event_outbox` inside the caller's active PostgreSQL transaction.
 * Guarantees atomicity with the underlying file metadata mutation (Transactional Outbox pattern).
 */
export async function enqueueOutboxEvent(
  db: PoolClient | FileQueries,
  input: OutboxEventInput
): Promise<OutboxRecordRow | null> {
  const {
    rows: [row],
  } = await db.query<OutboxRecordRow>(
    `INSERT INTO fs_event_outbox
       (event_type, location_id, parent_id, node_id, version_id, action, actor_user_id, visibility, payload)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)
     RETURNING *`,
    [
      input.eventType,
      input.locationId,
      input.parentId ?? null,
      input.nodeId ?? null,
      input.versionId ?? null,
      input.action,
      input.actorUserId ?? null,
      JSON.stringify(
        input.visibility ?? {
          locationCategory: 'project',
          ownerUserId: null,
          ownerLogin: null,
        }
      ),
      JSON.stringify(input.payload ?? {}),
    ]
  );
  return row ?? null;
}

/**
 * Queries persisted outbox events ordered by monotonic `seq` for durable cross-app consumers
 * (Message, Production Management, Knowledge Indexer, DSH Agents) or SSE Last-Event-ID replay.
 */
export async function readOutboxEvents(
  db: FileQueries,
  options: {
    afterSeq?: number;
    consumerId?: string;
    eventTypes?: string[];
    locationId?: string;
    limit?: number;
  } = {}
): Promise<{ events: OutboxEventDto[]; cursorSeq: number; rows: OutboxRecordRow[] }> {
  let effectiveAfterSeq = options.afterSeq ?? 0;
  if (options.afterSeq === undefined && options.consumerId) {
    const {
      rows: [cursor],
    } = await db.query<{ last_seq: string }>(
      'SELECT last_seq::text FROM fs_event_consumer_cursors WHERE consumer_id = $1',
      [options.consumerId]
    );
    effectiveAfterSeq = Number(cursor?.last_seq ?? 0);
  }

  const limit = Math.max(1, Math.min(500, options.limit ?? 100));
  const params: unknown[] = [effectiveAfterSeq];
  const conditions = ['seq > $1'];
  if (options.eventTypes && options.eventTypes.length > 0) {
    params.push(options.eventTypes);
    conditions.push(`event_type = ANY($${params.length}::text[])`);
  }
  if (options.locationId) {
    params.push(options.locationId);
    conditions.push(`location_id = $${params.length}`);
  }
  params.push(limit);

  const { rows } = await db.query<OutboxRecordRow>(
    `SELECT * FROM fs_event_outbox
     WHERE ${conditions.join(' AND ')}
     ORDER BY seq ASC
     LIMIT $${params.length}`,
    params
  );

  const events = rows.map(mapOutboxRecord);
  const cursorSeq = events.length > 0 ? events[events.length - 1]!.seq : effectiveAfterSeq;
  return { events, cursorSeq, rows };
}

/**
 * Advances a durable consumer's checkpoint in `fs_event_consumer_cursors` monotonically.
 */
export async function acknowledgeOutboxCursor(
  db: FileQueries,
  consumerId: string,
  lastSeq: number
): Promise<{ consumerId: string; lastSeq: number }> {
  const {
    rows: [row],
  } = await db.query<{ consumer_id: string; last_seq: string }>(
    `INSERT INTO fs_event_consumer_cursors (consumer_id, last_seq, updated_at)
     VALUES ($1, $2, now())
     ON CONFLICT (consumer_id) DO UPDATE
       SET last_seq = GREATEST(fs_event_consumer_cursors.last_seq, EXCLUDED.last_seq),
           updated_at = now()
     RETURNING consumer_id, last_seq::text`,
    [consumerId, lastSeq]
  );
  return {
    consumerId: row?.consumer_id ?? consumerId,
    lastSeq: Number(row?.last_seq ?? lastSeq),
  };
}

/**
 * PostgreSQL Transactional Outbox-backed `FileEventBus`:
 * - Works without Redis/Kafka/RabbitMQ (zero extra Docker services).
 * - Never touches `pool` during construction so offline OpenAPI export keeps 0 DB queries.
 * - Routes live committed events immediately to local SSE listeners while also polling
 *   `fs_event_outbox` for cross-instance delivery and durable replay via `Last-Event-ID`.
 */
export class PostgresOutboxEventBus implements FileEventBus {
  private readonly local = new InMemoryFileEventBus();
  private lastRelayedSeq = 0;
  private initializedHighWater = false;
  private polling = false;
  private timer: NodeJS.Timeout | null = null;
  private pruneTimer: NodeJS.Timeout | null = null;
  private readonly seenSeqs = new Set<number>();

  constructor(
    private readonly pool: Pool,
    private readonly options: { pollIntervalMs?: number; batchSize?: number } = {}
  ) {}

  publish(event: NodeChangedEvent): void {
    if (event.seq !== undefined) {
      this.rememberSeq(event.seq);
    }
    this.local.publish(event);
  }

  /**
   * Emits already-persisted outbox rows immediately after transaction commit, avoiding poll delay.
   */
  dispatchCommittedRows(rows: readonly (OutboxRecordRow | null | undefined)[]): void {
    for (const row of rows) {
      if (!row) continue;
      const seq = Number(row.seq);
      if (this.seenSeqs.has(seq)) continue;
      this.rememberSeq(seq);
      const nodeEvent = outboxRowToNodeChangedEvent(row);
      if (nodeEvent) {
        this.local.publish(nodeEvent);
      }
    }
  }

  subscribe(listener: NodeEventListener): () => void {
    return this.local.subscribe(listener);
  }

  async replayNodeEventsSince(afterSeq: number, locationId?: string, limit = 100): Promise<NodeChangedEvent[]> {
    const { rows } = await readOutboxEvents(this.pool, {
      afterSeq,
      locationId,
      limit,
    });
    const result: NodeChangedEvent[] = [];
    for (const row of rows) {
      const ev = outboxRowToNodeChangedEvent(row);
      if (ev) result.push(ev);
    }
    return result;
  }

  async pollOnce(): Promise<number> {
    if (this.polling) return 0;
    this.polling = true;
    try {
      if (!this.initializedHighWater) {
        const {
          rows: [maxRow],
        } = await this.pool.query<{ max_seq: string | null }>(
          'SELECT COALESCE(max(seq), 0)::text AS max_seq FROM fs_event_outbox'
        );
        this.lastRelayedSeq = Math.max(this.lastRelayedSeq, Number(maxRow?.max_seq ?? 0));
        this.initializedHighWater = true;
      }

      const batchSize = this.options.batchSize ?? 100;
      const { rows } = await this.pool.query<OutboxRecordRow>(
        `SELECT * FROM fs_event_outbox
         WHERE seq > $1
         ORDER BY seq ASC
         LIMIT $2`,
        [this.lastRelayedSeq, batchSize]
      );
      if (rows.length === 0) return 0;

      const dispatchedSeqs: number[] = [];
      for (const row of rows) {
        const seq = Number(row.seq);
        dispatchedSeqs.push(seq);
        if (seq > this.lastRelayedSeq) this.lastRelayedSeq = seq;
        if (this.seenSeqs.has(seq)) continue;
        this.rememberSeq(seq);
        const nodeEvent = outboxRowToNodeChangedEvent(row);
        if (nodeEvent) {
          this.local.publish(nodeEvent);
        }
      }

      await this.pool.query(
        `UPDATE fs_event_outbox
         SET dispatched_at = COALESCE(dispatched_at, now())
         WHERE seq = ANY($1::bigint[])`,
        [dispatchedSeqs]
      );
      return rows.length;
    } finally {
      this.polling = false;
    }
  }

  async pruneDispatchedOnce(retentionDays = 7, batchLimit = 2_000): Promise<number> {
    const days = Math.max(1, Math.floor(retentionDays));
    const res = await this.pool.query(
      `DELETE FROM fs_event_outbox
       WHERE seq IN (
         SELECT o.seq
         FROM fs_event_outbox o
         WHERE o.dispatched_at IS NOT NULL
           AND o.created_at < now() - ($1::text || ' days')::interval
           AND o.seq <= COALESCE((SELECT MIN(last_seq) FROM fs_event_consumer_cursors), o.seq)
         ORDER BY o.seq ASC
         LIMIT $2
       )`,
      [String(days), batchLimit]
    );
    return res.rowCount ?? 0;
  }

  startRelay(app?: FastifyInstance): void {
    if (this.timer) return;
    const intervalMs = this.options.pollIntervalMs ?? 1_500;
    this.timer = setInterval(() => {
      void this.pollOnce().catch((err: unknown) => {
        app?.log.warn({ err }, 'Outbox relay poll failed');
      });
    }, intervalMs).unref();
    this.pruneTimer = setInterval(() => {
      void this.pruneDispatchedOnce().catch((err: unknown) => {
        app?.log.warn({ err }, 'Outbox retention prune failed');
      });
    }, 15 * 60_000);
    this.pruneTimer.unref();
    app?.addHook('onClose', async () => {
      this.stopRelay();
    });
  }

  stopRelay(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.pruneTimer) {
      clearInterval(this.pruneTimer);
      this.pruneTimer = null;
    }
  }

  private rememberSeq(seq: number): void {
    this.seenSeqs.add(seq);
    if (seq > this.lastRelayedSeq) {
      this.lastRelayedSeq = seq;
    }
    if (this.seenSeqs.size > 4_096) {
      const oldest = this.seenSeqs.values().next().value;
      if (oldest !== undefined) this.seenSeqs.delete(oldest);
    }
  }
}
