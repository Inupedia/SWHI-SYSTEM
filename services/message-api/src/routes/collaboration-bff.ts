import {
  BusinessResourceSearchQuerySchema,
  fileRefToBusinessResourceRef,
  ResolveBusinessResourcesInputSchema,
  type BusinessResourceRef,
  type FileRef,
  type MessageItem,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { requireMessageSession, sendError } from '../auth/session.js';
import type { MessageApiConfig } from '../config/env.js';
import type { MessageEventBus } from '../events/bus.js';
import { insertOutboxStreamEvent } from '../events/outbox.js';
import { registerCollaborationTaskBffRoutes } from './collaboration-task-bff.js';

const CreateTaskFromMessageBodySchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(4000).optional(),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
  assigneeUserId: z.string().uuid().optional(),
  dueAt: z.string().datetime().optional(),
  operationId: z.string().trim().min(4).max(128).optional(),
});

export function registerCollaborationBffRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig,
  platformClient: PlatformAuthClient,
  eventBus: MessageEventBus
): void {
  registerCollaborationTaskBffRoutes(app, pool, config, platformClient, eventBus);
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/collaboration/resources/search',
    { schema: { body: BusinessResourceSearchQuerySchema } },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, false, platformClient);
      if (!session) return;
      if (!platformClient.searchCollaborationResources) {
        return reply.code(200).send({ items: [], total: 0 });
      }
      try {
        const result = await platformClient.searchCollaborationResources(
          { userId: session.userId, login: session.login, roles: session.roles },
          request.body
        );
        return reply.code(200).send(result);
      } catch (err) {
        return sendError(
          reply,
          502,
          'COLLABORATION_UNAVAILABLE',
          err instanceof Error ? err.message : 'Unable to search collaboration resources',
          request.id
        );
      }
    }
  );

  typedApp.post(
    '/api/v1/collaboration/resources/resolve',
    { schema: { body: ResolveBusinessResourcesInputSchema } },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, false, platformClient);
      if (!session) return;
      if (!platformClient.resolveCollaborationResources) {
        return reply.code(200).send({ items: [] });
      }
      try {
        const taskRefIds = Array.from(
          new Set(
            request.body.refs
              .filter((r) => r.type === 'task' && /^[0-9a-f-]{36}$/i.test(r.id))
              .map((r) => r.id)
          )
        );
        let authorizedTaskIds: string[] = [];
        if (taskRefIds.length > 0) {
          const authRes = await pool.query<{ linked_task_id: string }>(
            `SELECT DISTINCT m.linked_task_id::text AS linked_task_id
             FROM msg_messages m
             INNER JOIN msg_conversation_members cm ON cm.conversation_id = m.conversation_id
             WHERE cm.user_id = $1
               AND m.linked_task_id IS NOT NULL
               AND m.linked_task_id::text = ANY($2::text[])
               AND m.seq >= COALESCE(cm.visible_from_seq, 0)
               AND m.recalled_at IS NULL`,
            [session.userId, taskRefIds]
          );
          authorizedTaskIds = authRes.rows.map((r) => r.linked_task_id);
        }
        const items = await platformClient.resolveCollaborationResources(
          { userId: session.userId, login: session.login, roles: session.roles },
          request.body.refs,
          authorizedTaskIds.length > 0 ? { authorizedTaskIds } : undefined
        );
        return reply.code(200).send({ items });
      } catch (err) {
        return sendError(
          reply,
          502,
          'COLLABORATION_UNAVAILABLE',
          err instanceof Error ? err.message : 'Unable to resolve collaboration resources',
          request.id
        );
      }
    }
  );

  /**
   * Single idempotent Message BFF command for converting a message into a Collaboration Task:
   * 1. Verifies conversation membership and reads the source message's TRUE conversation & projectId.
   * 2. If `linked_task_id` already exists on the message, returns it idempotently (no duplicate tasks).
   * 3. Creates the task via Platform internal API using deterministic `operationId` (`msg-task:<messageId>`).
   * 4. Writes `linked_task_id` back to `msg_messages` and notifies SSE listeners.
   */
  typedApp.post(
    '/api/v1/messages/:id/create-task',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: CreateTaskFromMessageBodySchema,
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, true, platformClient);
      if (!session) return;
      if (!platformClient.createCollaborationTask) {
        return sendError(reply, 503, 'COLLABORATION_UNAVAILABLE', 'Task creation bridge unavailable', request.id);
      }

      const msgRes = await pool.query<{
        id: string;
        conversation_id: string;
        conversation_kind: string;
        body: string;
        mentions: BusinessResourceRef[] | null;
        attachments: FileRef[] | null;
        linked_task_id: string | null;
        project_id: string | null;
      }>(
        `SELECT m.id, m.conversation_id, c.kind AS conversation_kind, m.body, m.mentions, m.attachments, m.linked_task_id, c.project_id
         FROM msg_messages m
         INNER JOIN msg_conversations c ON c.id = m.conversation_id
         INNER JOIN msg_conversation_members cm ON cm.conversation_id = m.conversation_id
         WHERE m.id = $1
           AND cm.user_id = $2
           AND m.seq >= COALESCE(cm.visible_from_seq, 0)
           AND m.recalled_at IS NULL`,
        [request.params.id, session.userId]
      );
      const msg = msgRes.rows[0];
      if (!msg) {
        return sendError(reply, 404, 'NOT_FOUND', 'Message not found or access denied', request.id);
      }

      if (msg.linked_task_id) {
        return reply.code(200).send({
          alreadyLinked: true,
          taskId: msg.linked_task_id,
          messageId: msg.id,
        });
      }

      const membersRes = await pool.query<{ user_id: string }>(
        `SELECT user_id
         FROM msg_conversation_members
         WHERE conversation_id = $1
           AND COALESCE(member_kind, 'user') <> 'agent'`,
        [msg.conversation_id]
      );
      const participantUserIds = Array.from(
        new Set([session.userId, ...membersRes.rows.map((r) => r.user_id)])
      );
      const inferredDirectAssignee =
        !request.body.assigneeUserId && msg.conversation_kind === 'direct'
          ? participantUserIds.find((uid) => uid !== session.userId)
          : undefined;
      const effectiveAssigneeUserId = request.body.assigneeUserId ?? inferredDirectAssignee;

      const mentionRefs = Array.isArray(msg.mentions) ? msg.mentions : [];
      const attachmentRefs = (Array.isArray(msg.attachments) ? msg.attachments : []).map((att) =>
        fileRefToBusinessResourceRef(att, {
          ...(msg.project_id ? { projectId: msg.project_id } : {}),
        })
      );
      const linkedMap = new Map<string, BusinessResourceRef>();
      for (const ref of [...mentionRefs, ...attachmentRefs]) {
        linkedMap.set(`${ref.provider}:${ref.type}:${ref.id}:${ref.versionId ?? ''}`, ref);
      }

      const operationId = request.body.operationId ?? `msg-task:${msg.id}`;
      let task;
      try {
        task = await platformClient.createCollaborationTask(
          { userId: session.userId, login: session.login, roles: session.roles },
          {
            title: request.body.title,
            description: (request.body.description ?? msg.body).slice(0, 4000),
            priority: request.body.priority,
            ...(msg.project_id ? { projectId: msg.project_id } : {}),
            ...(effectiveAssigneeUserId ? { assigneeUserId: effectiveAssigneeUserId } : {}),
            ...(request.body.dueAt ? { dueAt: request.body.dueAt } : {}),
            sourceRef: {
              v: 1,
              type: 'message',
              id: msg.id,
              provider: 'system.message',
              ...(msg.project_id ? { projectId: msg.project_id } : {}),
              label: msg.body.slice(0, 80) || '消息附件',
            },
            linkedResources: Array.from(linkedMap.values()).slice(0, 30),
            participantUserIds,
            operationId,
          }
        );
      } catch (err) {
        request.log.error(
          { err, messageId: msg.id, operationId },
          'Failed to create collaboration task via platform-api'
        );
        return sendError(
          reply,
          502,
          'COLLABORATION_UNAVAILABLE',
          err instanceof Error ? err.message : 'Unable to create collaboration task',
          request.id
        );
      }

      // Cross-service link back-propagation with retry compensation:
      // Platform task creation uses deterministic `operationId` (`msg-task:<messageId>`),
      // so if local DB write transiently fails, retry locally and allow safe idempotent replay.
      let linkedTaskId = task.id;
      let backlinkPersisted = false;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const updated = await pool.query<{ id: string; linked_task_id: string }>(
            `UPDATE msg_messages
             SET linked_task_id = COALESCE(linked_task_id, $2)
             WHERE id = $1
             RETURNING id, linked_task_id`,
            [msg.id, task.id]
          );
          linkedTaskId = updated.rows[0]?.linked_task_id ?? task.id;
          backlinkPersisted = true;
          break;
        } catch (err) {
          request.log.warn(
            { err, attempt, messageId: msg.id, taskId: task.id, operationId },
            'Failed to persist linked_task_id back-link; retrying compensation'
          );
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
          }
        }
      }
      if (!backlinkPersisted) {
        return sendError(
          reply,
          503,
          'TASK_BACKLINK_RETRY_REQUIRED',
          `Task ${task.id} created (operationId=${operationId}) but message back-link failed; safe to retry`,
          request.id
        );
      }

      const streamEvent = {
        type: 'message.task_linked' as const,
        conversationId: msg.conversation_id,
        messageId: msg.id,
        linkedTaskId,
      };
      const outboxSeq = await insertOutboxStreamEvent(pool, {
        eventType: 'message.task_linked',
        conversationId: msg.conversation_id,
        actorId: session.userId,
        projectId: msg.project_id,
        resource: { v: 1, type: 'message', id: msg.id, provider: 'system.message' },
        payload: { linkedTaskId },
        streamEvent,
      }).catch(() => undefined);
      eventBus.publish(streamEvent, outboxSeq);

      return reply.code(201).send({
        alreadyLinked: false,
        task,
        taskId: linkedTaskId,
        messageId: msg.id as MessageItem['id'],
      });
    }
  );
}
