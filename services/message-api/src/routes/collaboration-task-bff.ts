import {
  UpdateCollaborationTaskInputSchema,
  type CollaborationTask,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { requireMessageSession, sendError } from '../auth/session.js';
import type { MessageApiConfig } from '../config/env.js';
import type { MessageEventBus } from '../events/bus.js';
import {
  buildConversationPatchSummary,
  incrementMemberUnreadCounters,
  insertOutboxStreamEvent,
} from '../events/outbox.js';
import { bindMessageFileRefs } from './message-grants.js';
import { mapMessageRow, runInTransaction, type MessageRow } from './message-helpers.js';

interface LinkedMessageContext {
  conversationId: string;
  messageId: string;
  projectId: string | null;
}

const STATUS_FEEDBACK_VERB: Record<CollaborationTask['status'], string> = {
  open: '重新打开了待办',
  in_progress: '开始处理待办',
  done: '已完成待办',
  cancelled: '已取消待办',
};

const STATUS_NOTIFY_TITLE: Record<CollaborationTask['status'], string> = {
  open: '待办已重新打开',
  in_progress: '待办正在处理中',
  done: '待办已完成',
  cancelled: '待办已取消',
};

function computeTaskExpired(task: CollaborationTask): boolean {
  if (task.status === 'done' || task.status === 'cancelled' || !task.dueAt) return false;
  const dueMs = Date.parse(task.dueAt);
  return !Number.isNaN(dueMs) && dueMs < Date.now();
}

async function findAuthorizedTaskLink(
  pool: Pool,
  userId: string,
  taskId: string
): Promise<LinkedMessageContext | null> {
  const res = await pool.query<{
    conversation_id: string;
    message_id: string;
    project_id: string | null;
  }>(
    `SELECT m.conversation_id, m.id AS message_id, c.project_id
     FROM msg_messages m
     INNER JOIN msg_conversations c ON c.id = m.conversation_id
     INNER JOIN msg_conversation_members cm ON cm.conversation_id = m.conversation_id
     WHERE cm.user_id = $1
       AND m.linked_task_id = $2
       AND m.seq >= COALESCE(cm.visible_from_seq, 0)
       AND m.recalled_at IS NULL
     ORDER BY m.seq ASC
     LIMIT 1`,
    [userId, taskId]
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    conversationId: row.conversation_id,
    messageId: row.message_id,
    projectId: row.project_id,
  };
}

export function registerCollaborationTaskBffRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig,
  platformClient: PlatformAuthClient,
  eventBus: MessageEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/api/v1/collaboration/tasks/:id',
    { schema: { params: z.object({ id: z.string().uuid() }) } },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, false, platformClient);
      if (!session) return;
      if (!platformClient.getCollaborationTask) {
        return sendError(reply, 503, 'COLLABORATION_UNAVAILABLE', 'Task detail bridge unavailable', request.id);
      }

      const linkCtx = await findAuthorizedTaskLink(pool, session.userId, request.params.id);
      try {
        const found = await platformClient.getCollaborationTask(
          { userId: session.userId, login: session.login, roles: session.roles },
          request.params.id,
          linkCtx ? { authorizedTaskIds: [request.params.id] } : undefined
        );
        if (!found) {
          return sendError(reply, 404, 'NOT_FOUND', 'Task not found or access denied', request.id);
        }
        return reply.code(200).send({
          item: found.item,
          creatorDisplayName: found.creatorDisplayName,
          sourceConversationId: linkCtx?.conversationId ?? null,
          sourceMessageId: linkCtx?.messageId ?? null,
          expired: computeTaskExpired(found.item),
        });
      } catch (err) {
        return sendError(
          reply,
          502,
          'COLLABORATION_UNAVAILABLE',
          err instanceof Error ? err.message : 'Unable to fetch collaboration task',
          request.id
        );
      }
    }
  );

  typedApp.patch(
    '/api/v1/collaboration/tasks/:id',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: UpdateCollaborationTaskInputSchema,
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, true, platformClient);
      if (!session) return;
      if (!platformClient.updateCollaborationTask) {
        return sendError(reply, 503, 'COLLABORATION_UNAVAILABLE', 'Task update bridge unavailable', request.id);
      }

      const linkCtx = await findAuthorizedTaskLink(pool, session.userId, request.params.id);
      let updated;
      try {
        updated = await platformClient.updateCollaborationTask(
          { userId: session.userId, login: session.login, roles: session.roles },
          request.params.id,
          request.body,
          linkCtx ? { authorizedTaskIds: [request.params.id] } : undefined
        );
      } catch (err) {
        return sendError(
          reply,
          502,
          'COLLABORATION_UNAVAILABLE',
          err instanceof Error ? err.message : 'Unable to update collaboration task',
          request.id
        );
      }
      if (!updated) {
        return sendError(reply, 404, 'NOT_FOUND', 'Task not found or access denied', request.id);
      }

      const task = updated.item;
      const statusChanged =
        request.body.status !== undefined && updated.previousStatus !== task.status;

      // 1. Live chat timeline feedback so the initiator & conversation members immediately see progress
      if (statusChanged && linkCtx) {
        const feedbackBody = `${session.displayName} ${STATUS_FEEDBACK_VERB[task.status]}「${task.title}」`;
        try {
          const posted = await runInTransaction(pool, async (db) => {
            await bindMessageFileRefs({
              db,
              config,
              actor: {
                userId: session.userId,
                login: session.login,
                displayName: session.displayName,
                roles: session.roles,
              },
              conversationId: linkCtx.conversationId,
              projectId: linkCtx.projectId,
              messageId: task.id,
              messageSeq: 0,
              attachments: [],
              mentions: [],
            });
            const ins = await db.query<MessageRow>(
              `INSERT INTO msg_messages
                 (conversation_id, sender_user_id, sender_display_name, body, reply_to_message_id, linked_task_id, sender_kind, status)
               VALUES ($1, $2, $3, $4, $5, $6, 'system', 'complete')
               RETURNING *`,
              [
                linkCtx.conversationId,
                session.userId,
                session.displayName,
                feedbackBody,
                linkCtx.messageId,
                task.id,
              ]
            );
            const msg = mapMessageRow(ins.rows[0]!);
            await db.query(
              `UPDATE msg_conversations
               SET last_message_preview = $2,
                   last_message_seq = GREATEST(last_message_seq, $3),
                   last_message_at = now(),
                   updated_at = now()
               WHERE id = $1`,
              [linkCtx.conversationId, feedbackBody.slice(0, 140), msg.seq]
            );
            await incrementMemberUnreadCounters(db, {
              conversationId: linkCtx.conversationId,
              senderUserId: session.userId,
              messageSeq: msg.seq,
              mentions: [],
            });
            const summary = buildConversationPatchSummary({
              message: msg,
              previewText: feedbackBody.slice(0, 140),
              mentions: [],
            });
            const streamEvent = {
              type: 'message.created' as const,
              conversationId: linkCtx.conversationId,
              message: msg,
              summary,
            };
            const outboxSeq = await insertOutboxStreamEvent(db, {
              eventType: 'message.sent',
              conversationId: linkCtx.conversationId,
              actorId: session.userId,
              projectId: linkCtx.projectId,
              resource: { v: 1, type: 'task', id: task.id, provider: 'system.collaboration', label: task.title },
              payload: { status: task.status, previousStatus: updated.previousStatus },
              streamEvent,
            });
            return { streamEvent, outboxSeq };
          });
          eventBus.publish(posted.streamEvent, posted.outboxSeq);
        } catch (err) {
          request.log.warn({ err, taskId: task.id }, 'Failed to post task status feedback message');
        }
      }

      // 2. Desktop notification feedback to creator / assignee (excluding the acting user)
      if (statusChanged && platformClient.deliverNotifications) {
        const recipients = Array.from(
          new Set(
            [task.creatorUserId, task.assigneeUserId].filter(
              (uid): uid is string => Boolean(uid && uid !== session.userId)
            )
          )
        );
        if (recipients.length > 0) {
          void platformClient
            .deliverNotifications({
              recipientUserIds: recipients,
              title: `${STATUS_NOTIFY_TITLE[task.status]}：${task.title}`,
              body: `${session.displayName} ${STATUS_FEEDBACK_VERB[task.status]}「${task.title}」`,
              route: `/tasks/${encodeURIComponent(task.id)}`,
              actionLabel: '查看待办',
            })
            .catch((err) => {
              request.log.warn({ err, taskId: task.id }, 'Failed to deliver task feedback notification');
            });
        }
      }

      return reply.code(200).send({
        item: task,
        creatorDisplayName: updated.creatorDisplayName,
        sourceConversationId: linkCtx?.conversationId ?? null,
        sourceMessageId: linkCtx?.messageId ?? null,
        expired: computeTaskExpired(task),
      });
    }
  );
}
