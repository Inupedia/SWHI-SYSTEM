import {
  CollaborationTaskSchema,
  CreateCollaborationTaskInputSchema,
  UpdateCollaborationTaskInputSchema,
  type BusinessResourceRef,
  type CollaborationTask,
  type CreateCollaborationTaskInput,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformApiConfig } from '../config/env.js';
import type { PlatformEventBus } from '../events/bus.js';
import { publishCollabTaskInvalidation } from '../events/routes.js';
import { sendApiError } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';

interface TaskRow {
  id: string;
  title: string;
  description: string;
  status: CollaborationTask['status'];
  priority: CollaborationTask['priority'];
  project_id: string | null;
  assignee_user_id: string | null;
  assignee_display_name?: string | null;
  creator_user_id: string;
  creator_display_name?: string | null;
  due_at: Date | null;
  source_ref: BusinessResourceRef | null;
  linked_resources: BusinessResourceRef[] | null;
  created_at: Date;
  updated_at: Date;
}

function mapTaskRow(row: TaskRow): CollaborationTask {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    status: row.status,
    priority: row.priority,
    projectId: row.project_id,
    assigneeUserId: row.assignee_user_id,
    assigneeDisplayName: row.assignee_display_name ?? null,
    creatorUserId: row.creator_user_id,
    dueAt: row.due_at
      ? row.due_at instanceof Date
        ? row.due_at.toISOString()
        : new Date(row.due_at).toISOString()
      : null,
    sourceRef: row.source_ref ?? null,
    linkedResources: Array.isArray(row.linked_resources) ? row.linked_resources : [],
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : new Date(row.created_at).toISOString(),
    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : new Date(row.updated_at).toISOString(),
  };
}

async function enqueueCollabEvent(
  pool: Pool,
  input: {
    eventType: string;
    actorId: string;
    projectId?: string | null;
    resource: BusinessResourceRef;
    payload?: Record<string, unknown>;
    correlationId?: string;
  }
): Promise<void> {
  await pool.query(
    `INSERT INTO collab_event_outbox
       (event_type, source, actor_id, project_id, resource, payload, correlation_id)
     VALUES ($1, 'system.collaboration', $2, $3, $4::jsonb, $5::jsonb, $6)`,
    [
      input.eventType,
      input.actorId,
      input.projectId ?? null,
      JSON.stringify(input.resource),
      JSON.stringify(input.payload ?? {}),
      input.correlationId ?? null,
    ]
  );
}

async function runInTaskTx<T>(
  pool: Pool,
  fn: (db: Pick<Pool, 'query'>) => Promise<T>
): Promise<T> {
  if (typeof (pool as { connect?: unknown }).connect !== 'function') {
    return fn(pool);
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client as unknown as Pick<Pool, 'query'>);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function createCollaborationTaskIdempotent(params: {
  pool: Pool;
  actorUserId: string;
  body: CreateCollaborationTaskInput & { operationId?: string; participantUserIds?: string[] };
  correlationId: string;
}): Promise<{ task: CollaborationTask; created: boolean }> {
  const { pool, actorUserId, body, correlationId } = params;
  const participantIds = Array.from(
    new Set(
      [
        actorUserId,
        ...(body.assigneeUserId ? [body.assigneeUserId] : []),
        ...(body.participantUserIds ?? []),
      ].filter((id): id is string => Boolean(id))
    )
  );

  return runInTaskTx(pool, async (db) => {
    if (body.operationId) {
      const existing = await db.query<TaskRow>(
        `SELECT * FROM collab_tasks WHERE operation_id = $1`,
        [body.operationId]
      );
      if (existing.rows[0]) {
        return { task: mapTaskRow(existing.rows[0]), created: false };
      }
    }

    const { rows } = await db.query<TaskRow>(
      `INSERT INTO collab_tasks
         (title, description, priority, project_id, assignee_user_id, creator_user_id,
          due_at, source_ref, linked_resources, operation_id, participant_user_ids)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11::uuid[])
       ON CONFLICT (operation_id) WHERE operation_id IS NOT NULL DO NOTHING
       RETURNING *`,
      [
        body.title,
        body.description ?? '',
        body.priority,
        body.projectId ?? body.sourceRef?.projectId ?? null,
        body.assigneeUserId ?? null,
        actorUserId,
        body.dueAt ?? null,
        body.sourceRef ? JSON.stringify(body.sourceRef) : null,
        JSON.stringify(body.linkedResources ?? []),
        body.operationId ?? null,
        participantIds,
      ]
    );

    if (rows.length === 0 && body.operationId) {
      const existing = await db.query<TaskRow>(
        `SELECT * FROM collab_tasks WHERE operation_id = $1`,
        [body.operationId]
      );
      if (existing.rows[0]) {
        return { task: mapTaskRow(existing.rows[0]), created: false };
      }
    }

    const task = mapTaskRow(rows[0]!);
    const taskRef: BusinessResourceRef = {
      v: 1,
      type: 'task',
      id: task.id,
      provider: 'system.collaboration',
      ...(task.projectId ? { projectId: task.projectId } : {}),
      label: task.title,
    };

    if (body.sourceRef) {
      await db.query(
        `INSERT INTO collab_resource_relations
           (source_provider, source_type, source_id, source_label, relation_type,
            target_provider, target_type, target_id, target_version_id, target_label,
            project_id, created_by_user_id)
         VALUES ('system.collaboration', 'task', $1, $2, 'derived_from', $3, $4, $5, $6, $7, $8, $9)`,
        [
          task.id,
          task.title,
          body.sourceRef.provider,
          body.sourceRef.type,
          body.sourceRef.id,
          body.sourceRef.versionId ?? null,
          body.sourceRef.label ?? null,
          task.projectId ?? null,
          actorUserId,
        ]
      );
    }

    await enqueueCollabEvent(db as Pool, {
      eventType: 'task.created',
      actorId: actorUserId,
      projectId: task.projectId,
      resource: taskRef,
      payload: {
        title: task.title,
        priority: task.priority,
        assigneeUserId: task.assigneeUserId,
        sourceRef: task.sourceRef,
      },
      correlationId,
    });

    return { task, created: true };
  });
}

export async function getCollaborationTaskAuthorized(params: {
  pool: Pool;
  taskId: string;
  actorUserId: string;
  isAdmin: boolean;
  authorizedTaskIds?: readonly string[];
}): Promise<{ task: CollaborationTask; creatorDisplayName: string | null } | null> {
  const { pool, taskId, actorUserId, isAdmin, authorizedTaskIds } = params;
  const isVerifiedByBff = Boolean(authorizedTaskIds?.includes(taskId));
  const queryParams: unknown[] = [taskId];
  let authClause = '';
  if (!isAdmin && !isVerifiedByBff) {
    queryParams.push(actorUserId);
    authClause = ` AND (t.creator_user_id = $2 OR t.assignee_user_id = $2 OR $2 = ANY(t.participant_user_ids))`;
  }
  const { rows } = await pool.query<TaskRow>(
    `SELECT t.*,
            au.display_name AS assignee_display_name,
            cu.display_name AS creator_display_name
     FROM collab_tasks t
     LEFT JOIN users au ON au.id = t.assignee_user_id
     LEFT JOIN users cu ON cu.id = t.creator_user_id
     WHERE t.id = $1${authClause}`,
    queryParams
  );
  const row = rows[0];
  if (!row) return null;
  return {
    task: mapTaskRow(row),
    creatorDisplayName: row.creator_display_name ?? null,
  };
}

export async function updateCollaborationTaskAuthorized(params: {
  pool: Pool;
  taskId: string;
  actorUserId: string;
  isAdmin: boolean;
  authorizedTaskIds?: readonly string[];
  body: z.infer<typeof UpdateCollaborationTaskInputSchema>;
  correlationId: string;
}): Promise<{
  task: CollaborationTask;
  previousStatus: CollaborationTask['status'];
  creatorDisplayName: string | null;
} | null> {
  const { pool, taskId, actorUserId, isAdmin, authorizedTaskIds, body, correlationId } = params;
  const existing = await getCollaborationTaskAuthorized({
    pool,
    taskId,
    actorUserId,
    isAdmin,
    authorizedTaskIds,
  });
  if (!existing) return null;

  const sets: string[] = ['updated_at = now()'];
  const sqlParams: unknown[] = [taskId];
  if (body.title !== undefined) {
    sqlParams.push(body.title);
    sets.push(`title = $${sqlParams.length}`);
  }
  if (body.description !== undefined) {
    sqlParams.push(body.description);
    sets.push(`description = $${sqlParams.length}`);
  }
  if (body.status !== undefined) {
    sqlParams.push(body.status);
    sets.push(`status = $${sqlParams.length}`);
  }
  if (body.priority !== undefined) {
    sqlParams.push(body.priority);
    sets.push(`priority = $${sqlParams.length}`);
  }
  if (body.assigneeUserId !== undefined) {
    sqlParams.push(body.assigneeUserId);
    sets.push(`assignee_user_id = $${sqlParams.length}`);
  }
  if (body.dueAt !== undefined) {
    sqlParams.push(body.dueAt);
    sets.push(`due_at = $${sqlParams.length}`);
  }

  const isVerifiedByBff = Boolean(authorizedTaskIds?.includes(taskId));
  let authClause = '';
  if (!isAdmin && !isVerifiedByBff) {
    sqlParams.push(actorUserId);
    authClause = ` AND (creator_user_id = $${sqlParams.length} OR assignee_user_id = $${sqlParams.length} OR $${sqlParams.length} = ANY(participant_user_ids))`;
  }

  const { rows } = await pool.query<TaskRow>(
    `UPDATE collab_tasks SET ${sets.join(', ')} WHERE id = $1${authClause} RETURNING *`,
    sqlParams
  );
  if (rows.length === 0) return null;

  const refreshed = await getCollaborationTaskAuthorized({
    pool,
    taskId,
    actorUserId,
    isAdmin: true,
  });
  const task = refreshed?.task ?? mapTaskRow(rows[0]!);
  if (body.status !== undefined || body.assigneeUserId !== undefined) {
    await enqueueCollabEvent(pool, {
      eventType:
        body.status === 'done'
          ? 'task.completed'
          : body.status !== undefined
            ? 'task.status_changed'
            : 'task.assigned',
      actorId: actorUserId,
      projectId: task.projectId,
      resource: {
        v: 1,
        type: 'task',
        id: task.id,
        provider: 'system.collaboration',
        ...(task.projectId ? { projectId: task.projectId } : {}),
        label: task.title,
      },
      payload: {
        previousStatus: existing.task.status,
        status: task.status,
        assigneeUserId: task.assigneeUserId,
      },
      correlationId,
    });
  }
  return {
    task,
    previousStatus: existing.task.status,
    creatorDisplayName: refreshed?.creatorDisplayName ?? existing.creatorDisplayName,
  };
}

export function registerCollaborationTaskRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig,
  eventBus?: PlatformEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/api/v1/collaboration/tasks',
    {
      schema: {
        tags: ['Collaboration'],
        summary: 'List cross-app collaboration tasks visible to the authenticated user',
        operationId: 'listCollaborationTasks',
        querystring: z.object({
          projectId: z.string().trim().max(128).optional(),
          status: z.enum(['open', 'in_progress', 'done', 'cancelled']).optional(),
          assigneeUserId: z.string().uuid().optional(),
        }),
        response: {
          200: z.object({ items: z.array(CollaborationTaskSchema) }),
          401: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const session = requireUnlockedSession(request, reply, config, false);
      if (!session) return;
      const isAdmin = session.user.roles.includes('platform_admin');
      const params: unknown[] = [];
      const where: string[] = [];
      if (!isAdmin) {
        params.push(session.user.id);
        where.push(
          `(t.creator_user_id = $${params.length} OR t.assignee_user_id = $${params.length} OR $${params.length} = ANY(t.participant_user_ids))`
        );
      }
      if (request.query.projectId) {
        params.push(request.query.projectId);
        where.push(`t.project_id = $${params.length}`);
      }
      if (request.query.status) {
        params.push(request.query.status);
        where.push(`t.status = $${params.length}`);
      }
      if (request.query.assigneeUserId) {
        params.push(request.query.assigneeUserId);
        where.push(`t.assignee_user_id = $${params.length}`);
      }
      const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const { rows } = await pool.query<TaskRow>(
        `SELECT t.*, u.display_name AS assignee_display_name
         FROM collab_tasks t
         LEFT JOIN users u ON u.id = t.assignee_user_id
         ${clause}
         ORDER BY t.updated_at DESC
         LIMIT 100`,
        params
      );
      return reply.code(200).send({ items: rows.map(mapTaskRow) });
    }
  );

  typedApp.post(
    '/api/v1/collaboration/tasks',
    {
      schema: {
        tags: ['Collaboration'],
        summary: 'Create a collaboration task (optionally derived from a message or linked resources)',
        operationId: 'createCollaborationTask',
        body: CreateCollaborationTaskInputSchema,
        response: {
          201: z.object({ item: CollaborationTaskSchema }),
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const session = requireUnlockedSession(request, reply, config, true);
      if (!session) return;
      const { task } = await createCollaborationTaskIdempotent({
        pool,
        actorUserId: session.user.id,
        body: request.body,
        correlationId: request.id,
      });
      publishCollabTaskInvalidation(eventBus, task, [session.user.id]);
      return reply.code(201).send({ item: task });
    }
  );

  typedApp.patch(
    '/api/v1/collaboration/tasks/:id',
    {
      schema: {
        tags: ['Collaboration'],
        summary: 'Update a collaboration task status, priority, or assignee (creator/assignee/admin only)',
        operationId: 'updateCollaborationTask',
        params: z.object({ id: z.string().uuid() }),
        body: UpdateCollaborationTaskInputSchema,
        response: {
          200: z.object({ item: CollaborationTaskSchema }),
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const session = requireUnlockedSession(request, reply, config, true);
      if (!session) return;
      const updated = await updateCollaborationTaskAuthorized({
        pool,
        taskId: request.params.id,
        actorUserId: session.user.id,
        isAdmin: session.user.roles.includes('platform_admin'),
        body: request.body,
        correlationId: request.id,
      });
      if (!updated) {
        return sendApiError(reply, 404, 'NOT_FOUND', 'Collaboration task not found or access denied', request.id);
      }
      publishCollabTaskInvalidation(eventBus, updated.task, [session.user.id]);
      return reply.code(200).send({ item: updated.task });
    }
  );
}
