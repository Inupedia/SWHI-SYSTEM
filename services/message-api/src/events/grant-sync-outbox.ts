import type { Pool, PoolClient } from 'pg';
import type { MessageApiConfig } from '../config/env.js';
import {
  hasMessageFileRefs,
  revokeMessageAttachmentGrants,
  syncConversationMembersToFileApi,
  type ConversationMemberVisibilityRecord,
} from '../routes/message-grants.js';
import { mapMessageRow, type MessageRow } from '../routes/message-helpers.js';

type Queryable = Pick<Pool | PoolClient, 'query'>;

interface GrantOutboxRow {
  id: string | number;
  task_kind: 'principal_sync' | 'revoke_message_grants';
  dedupe_key: string;
  payload: Record<string, unknown>;
  attempt_count: number;
}

function isMissingOutboxTableError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  const msg = err instanceof Error ? err.message : '';
  return code === '42P01' || msg.includes('msg_file_grant_outbox');
}

/**
 * Enqueues a conversation member visibility change in `msg_file_grant_outbox` inside the
 * caller's database transaction so member removals cannot leak attachment read grants on network jitter.
 */
export async function enqueueMemberGrantSync(
  db: Queryable,
  conversationId: string,
  records: readonly ConversationMemberVisibilityRecord[]
): Promise<boolean> {
  if (records.length === 0) return false;
  for (const record of records) {
    const dedupeKey = `${conversationId}:${record.userId}`;
    try {
      await db.query(
        `INSERT INTO msg_file_grant_outbox (task_kind, dedupe_key, payload, next_attempt_at)
         VALUES ('principal_sync', $1, $2::jsonb, now())
         ON CONFLICT (task_kind, dedupe_key) WHERE dispatched_at IS NULL
         DO UPDATE SET
           payload = EXCLUDED.payload,
           next_attempt_at = now()`,
        [
          dedupeKey,
          JSON.stringify({
            conversationId,
            record,
          }),
        ]
      );
    } catch (err) {
      if (isMissingOutboxTableError(err)) return false;
      throw err;
    }
  }
  return true;
}

/**
 * Enqueues a message attachment grant revocation in `msg_file_grant_outbox` inside the
 * caller's database transaction when a message is recalled.
 */
export async function enqueueMessageGrantRevocation(
  db: Queryable,
  actorUserId: string,
  messageId: string
): Promise<boolean> {
  try {
    await db.query(
      `INSERT INTO msg_file_grant_outbox (task_kind, dedupe_key, payload, next_attempt_at)
       VALUES ('revoke_message_grants', $1, $2::jsonb, now())
       ON CONFLICT (task_kind, dedupe_key) WHERE dispatched_at IS NULL
       DO UPDATE SET
         payload = EXCLUDED.payload,
         next_attempt_at = now()`,
      [messageId, JSON.stringify({ actorUserId, messageId })]
    );
    return true;
  } catch (err) {
    if (isMissingOutboxTableError(err)) return false;
    throw err;
  }
}

function computeRetryBackoffSeconds(attemptCount: number): number {
  return Math.min(300, Math.pow(2, Math.min(attemptCount, 8)) * 2);
}

/**
 * Flushes due `msg_file_grant_outbox` rows to `file-api` with `FOR UPDATE SKIP LOCKED`
 * concurrency safety and exponential backoff on transient failures.
 */
export async function flushPendingFileGrantOutboxOnce(
  pool: Pool,
  config: MessageApiConfig,
  options?: { batchSize?: number; onWarn?: (err: unknown) => void }
): Promise<{ delivered: number; retried: number }> {
  if (!config.fileApi) return { delivered: 0, retried: 0 };
  const batchSize = options?.batchSize ?? 40;
  let client: PoolClient | null = null;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    const due = await client.query<GrantOutboxRow>(
      `SELECT id, task_kind, dedupe_key, payload, attempt_count
       FROM msg_file_grant_outbox
       WHERE dispatched_at IS NULL AND next_attempt_at <= now()
       ORDER BY next_attempt_at ASC, id ASC
       LIMIT $1
       FOR UPDATE SKIP LOCKED`,
      [batchSize]
    );

    let delivered = 0;
    let retried = 0;
    for (const row of due.rows) {
      let ok = false;
      if (row.task_kind === 'principal_sync') {
        const conversationId =
          typeof row.payload?.conversationId === 'string' ? row.payload.conversationId : '';
        const rec = row.payload?.record as ConversationMemberVisibilityRecord | undefined;
        if (conversationId && rec && typeof rec.userId === 'string') {
          ok = await syncConversationMembersToFileApi(config, conversationId, [rec]);
        } else {
          ok = true; // Malformed payload cannot succeed on retry; mark settled
        }
      } else if (row.task_kind === 'revoke_message_grants') {
        const actorUserId =
          typeof row.payload?.actorUserId === 'string' ? row.payload.actorUserId : '';
        const messageId =
          typeof row.payload?.messageId === 'string' ? row.payload.messageId : '';
        ok =
          actorUserId && messageId
            ? await revokeMessageAttachmentGrants(config, actorUserId, messageId)
            : true;
      }

      if (ok) {
        await client.query(
          `UPDATE msg_file_grant_outbox
           SET dispatched_at = now(), last_error = NULL
           WHERE id = $1`,
          [row.id]
        );
        delivered += 1;
      } else {
        const nextAttempts = Number(row.attempt_count ?? 0) + 1;
        const delaySec = computeRetryBackoffSeconds(nextAttempts);
        await client.query(
          `UPDATE msg_file_grant_outbox
           SET attempt_count = $2,
               next_attempt_at = now() + ($3::text || ' seconds')::interval,
               last_error = 'file-api grant sync unreachable or rejected'
           WHERE id = $1`,
          [row.id, nextAttempts, String(delaySec)]
        );
        retried += 1;
      }
    }

    await client.query('COMMIT');
    return { delivered, retried };
  } catch (err) {
    await client?.query('ROLLBACK').catch(() => {});
    if (!isMissingOutboxTableError(err)) {
      options?.onWarn?.(err);
    }
    return { delivered: 0, retried: 0 };
  } finally {
    client?.release();
  }
}

/**
 * Delivers member sync immediately when outbox table isn't available (unit tests),
 * or triggers an immediate non-blocking flush of committed outbox items.
 */
export async function syncOrFlushMemberGrantsPostCommit(params: {
  pool: Pool;
  config: MessageApiConfig;
  enqueuedInTx: boolean;
  conversationId: string;
  records: readonly ConversationMemberVisibilityRecord[];
  onWarn?: (err: unknown) => void;
}): Promise<void> {
  if (!params.config.fileApi || params.records.length === 0) return;
  if (!params.enqueuedInTx) {
    const ok = await syncConversationMembersToFileApi(
      params.config,
      params.conversationId,
      params.records
    );
    if (!ok) {
      params.onWarn?.(new Error(`Direct member grant sync failed for ${params.conversationId}`));
    }
    return;
  }
  await flushPendingFileGrantOutboxOnce(params.pool, params.config, {
    onWarn: params.onWarn,
  });
}

export async function revokeOrFlushMessageGrantsPostCommit(params: {
  pool: Pool;
  config: MessageApiConfig;
  enqueuedInTx: boolean;
  actorUserId: string;
  messageId: string;
  onWarn?: (err: unknown) => void;
}): Promise<void> {
  if (!params.config.fileApi) return;
  if (!params.enqueuedInTx) {
    const ok = await revokeMessageAttachmentGrants(
      params.config,
      params.actorUserId,
      params.messageId
    );
    if (!ok) {
      params.onWarn?.(new Error(`Direct message grant revoke failed for ${params.messageId}`));
    }
    return;
  }
  await flushPendingFileGrantOutboxOnce(params.pool, params.config, {
    onWarn: params.onWarn,
  });
}

/**
 * Periodic reconciliation (`message-api` authoritative state -> `file-api` principals & recalled grants):
 * 1. Pushes authoritative active human member snapshots for recently updated conversations.
 * 2. Re-applies idempotent grant revocations for recently recalled file-bearing messages.
 */
export async function reconcileFileGrantsAndPrincipalsOnce(
  pool: Pool,
  config: MessageApiConfig,
  onWarn?: (err: unknown) => void
): Promise<{ conversationsSynced: number; recalledMessagesChecked: number }> {
  if (!config.fileApi) {
    return { conversationsSynced: 0, recalledMessagesChecked: 0 };
  }
  let conversationsSynced = 0;
  let recalledMessagesChecked = 0;
  try {
    const convs = await pool.query<{ id: string }>(
      `SELECT id
       FROM msg_conversations
       WHERE updated_at > now() - interval '48 hours'
       ORDER BY updated_at DESC
       LIMIT 100`
    );
    for (const conv of convs.rows) {
      const members = await pool.query<{
        user_id: string;
        visible_from_seq: string | number | null;
        member_kind: string | null;
      }>(
        `SELECT user_id, visible_from_seq, member_kind
         FROM msg_conversation_members
         WHERE conversation_id = $1`,
        [conv.id]
      );
      const records: ConversationMemberVisibilityRecord[] = members.rows
        .filter((m) => (m.member_kind ?? 'user') !== 'agent')
        .map((m) => ({
          userId: m.user_id,
          visibleFromSeq: Number(m.visible_from_seq ?? 0),
          active: true,
        }));
      if (records.length > 0) {
        const ok = await syncConversationMembersToFileApi(config, conv.id, records);
        if (ok) conversationsSynced += 1;
      }
    }

    const recalled = await pool.query<MessageRow>(
      `SELECT *
       FROM msg_messages
       WHERE recalled_at IS NOT NULL
         AND recalled_at > now() - interval '48 hours'
       ORDER BY recalled_at DESC
       LIMIT 100`
    );
    for (const row of recalled.rows) {
      const mapped = mapMessageRow(row);
      if (
        hasMessageFileRefs({
          attachments: mapped.attachments,
          segments: mapped.segments,
          mentions: mapped.mentions,
          card: mapped.card,
        })
      ) {
        await revokeMessageAttachmentGrants(config, mapped.senderUserId, mapped.id);
        recalledMessagesChecked += 1;
      }
    }
  } catch (err) {
    onWarn?.(err);
  }
  return { conversationsSynced, recalledMessagesChecked };
}

/**
 * Bounded retention pruning for `msg_event_outbox` and settled `msg_file_grant_outbox` rows
 * so neither table grows without bound.
 */
export async function pruneMessageOutboxesOnce(
  pool: Pool,
  retentionDays = 7,
  batchLimit = 2_000
): Promise<{ prunedEvents: number; prunedGrantTasks: number }> {
  let prunedEvents = 0;
  let prunedGrantTasks = 0;
  const days = Math.max(1, Math.floor(retentionDays));
  try {
    const evRes = await pool.query(
      `DELETE FROM msg_event_outbox
       WHERE seq IN (
         SELECT seq FROM msg_event_outbox
         WHERE created_at < now() - ($1::text || ' days')::interval
         ORDER BY seq ASC
         LIMIT $2
       )`,
      [String(days), batchLimit]
    );
    prunedEvents = evRes.rowCount ?? 0;
  } catch {
    // Table may not exist in lightweight unit-test mocks
  }

  try {
    const grantRes = await pool.query(
      `DELETE FROM msg_file_grant_outbox
       WHERE id IN (
         SELECT id FROM msg_file_grant_outbox
         WHERE dispatched_at IS NOT NULL
           AND dispatched_at < now() - ($1::text || ' days')::interval
         ORDER BY id ASC
         LIMIT $2
       )`,
      [String(days), batchLimit]
    );
    prunedGrantTasks = grantRes.rowCount ?? 0;
  } catch {
    // Ignore when table absent in mocks
  }

  return { prunedEvents, prunedGrantTasks };
}

export class MessageGrantSyncWorker {
  private retryTimer: NodeJS.Timeout | null = null;
  private reconcileTimer: NodeJS.Timeout | null = null;
  private pruneTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly pool: Pool,
    private readonly config: MessageApiConfig,
    private readonly onWarn?: (err: unknown) => void
  ) {}

  start(): void {
    if (this.retryTimer) return;
    this.retryTimer = setInterval(() => {
      void flushPendingFileGrantOutboxOnce(this.pool, this.config, {
        onWarn: this.onWarn,
      });
    }, 5_000);
    this.retryTimer.unref();

    this.reconcileTimer = setInterval(() => {
      void reconcileFileGrantsAndPrincipalsOnce(this.pool, this.config, this.onWarn);
    }, 10 * 60_000);
    this.reconcileTimer.unref();

    this.pruneTimer = setInterval(() => {
      void pruneMessageOutboxesOnce(this.pool);
    }, 30 * 60_000);
    this.pruneTimer.unref();
  }

  stop(): void {
    if (this.retryTimer) {
      clearInterval(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.reconcileTimer) {
      clearInterval(this.reconcileTimer);
      this.reconcileTimer = null;
    }
    if (this.pruneTimer) {
      clearInterval(this.pruneTimer);
      this.pruneTimer = null;
    }
  }
}
