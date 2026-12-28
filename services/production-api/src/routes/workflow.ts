import { randomUUID } from 'node:crypto';
import type { PlatformEventPublisher } from '@swhi/service-kit';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { checkProjectAccess } from '../auth/scope.js';
import { requireBusinessSession, sendError, verifyTrustedOrigin } from '../auth/session.js';
import type { ProductionApiConfig } from '../config/env.js';
import type { UpstreamTokenCache } from '../ext/token-cache.js';
import {
  ensureProjectWorkspaceLinks,
  publishWorkflowCard,
} from '../message-bridge/client.js';
import { registerWorkflowHandoffAndDeliveryRoutes } from './workflow-handoffs.js';
import { buildProjectCreatedCard, CreateProjectBodySchema } from './workflow-helpers.js';
import { registerWorkflowTaskRoutes } from './workflow-tasks.js';

interface ProjectMetaRow {
  id: string;
  code: string;
  name: string;
  current_stage_id: string;
  conversation_id: string | null;
  file_space_root_id: string | null;
  status: string;
}

function defaultDateOffset(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

async function loadProjectMeta(pool: Pool, projectId: string): Promise<ProjectMetaRow | null> {
  const res = await pool.query<ProjectMetaRow>(
    `SELECT id, code, name, current_stage_id, conversation_id, file_space_root_id, status
     FROM pm_projects WHERE id = $1`,
    [projectId]
  );
  return res.rows[0] ?? null;
}

export function registerWorkflowRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: ProductionApiConfig,
  platformClient: PlatformAuthClient,
  tokenCache: UpstreamTokenCache,
  eventPublisher?: PlatformEventPublisher
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const auth = (request: FastifyRequest, reply: FastifyReply) =>
    requireBusinessSession(request, reply, pool, config, platformClient, {
      onSessionInvalidated: (sid) => tokenCache.deleteBySession(sid),
    });

  // 1. Create project + default stage + membership + auto-provision Files Space & Message Group
  typedApp.post(
    '/api/v1/projects',
    { schema: { hide: true, tags: ['Workflow'], body: CreateProjectBodySchema } },
    async (request, reply) => {
      if (!verifyTrustedOrigin(request, reply, config)) return;
      const session = await auth(request, reply);
      if (!session) return;

      const body = request.body;
      const projectId = `prj-${randomUUID().slice(0, 8)}`;
      const stageId = `stg-${randomUUID().slice(0, 8)}`;
      const startDate = body.startDate ?? defaultDateOffset(0);
      const endDate = body.endDate ?? defaultDateOffset(90);

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `INSERT INTO pm_projects
             (id, code, name, type, region, basin, owner_name, contract_ref, lead_id, lead_name,
              status, current_stage_id, accessible, description, enterprise_project_id, created_by_user_id, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, '进行中', $11, true, $12, $13, $14, now())`,
          [
            projectId,
            body.code,
            body.name,
            body.type,
            body.region,
            body.basin,
            body.ownerName,
            body.contractRef,
            session.user.login,
            session.user.displayName,
            stageId,
            body.description,
            body.enterpriseProjectId ?? null,
            session.user.id,
          ]
        );
        await client.query(
          `INSERT INTO pm_stages (id, project_id, name, status, start_date, end_date, approved_hours, sort_order)
           VALUES ($1, $2, $3, '进行中', $4::date, $5::date, 160, 1)`,
          [stageId, projectId, body.stageName, startDate, endDate]
        );
        await client.query(
          `INSERT INTO pm_milestones (id, project_id, stage_id, title, target_date, done)
           VALUES ($1, $2, $3, $4, $5::date, false)`,
          [`ms-${randomUUID().slice(0, 8)}`, projectId, stageId, `${body.stageName}成果评审交付`, endDate]
        );
        const logins = new Set<string>([session.user.login, ...body.memberLogins]);
        for (const login of logins) {
          await client.query(
            `INSERT INTO pm_project_memberships (project_id, user_login, role_code, scope_level, active, updated_at)
             VALUES ($1, $2, $3, 'project', true, now())
             ON CONFLICT (project_id, user_login) DO UPDATE SET active = true, updated_at = now()`,
            [projectId, login, login === session.user.login ? 'project_lead' : 'member']
          );
        }
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        const pgErr = err as { code?: string };
        if (pgErr.code === '23505') {
          return sendError(reply, 409, 'DUPLICATE_PROJECT_CODE', `项目编号「${body.code}」已存在`, request.id);
        }
        throw err;
      } finally {
        client.release();
      }

      const links = await ensureProjectWorkspaceLinks({
        pool,
        config,
        actor: session.user,
        project: { id: projectId, code: body.code, name: body.name },
        memberUserIds: body.memberUserIds,
      });

      if (links.conversationId) {
        await publishWorkflowCard(config, {
          conversationId: links.conversationId,
          senderUserId: session.user.id,
          senderLogin: session.user.login,
          senderRoles: session.user.roles,
          senderDisplayName: session.user.displayName,
          cardKey: `pm:project:${projectId}:created`,
          body: `项目「${body.name}」已完成立项建档并建立协同工作空间`,
          card: buildProjectCreatedCard({
            projectId,
            stageId,
            code: body.code,
            name: body.name,
            stageName: body.stageName,
            leadName: session.user.displayName,
            fileSpaceReady: Boolean(links.fileSpaceRootId),
          }),
        });
      }

      const recipientUserIds = Array.from(
        new Set([session.user.id, ...(body.memberUserIds ?? [])])
      );
      eventPublisher?.publishFireAndForget({
        topic: 'pm.project.changed',
        scope: { kind: 'users', userIds: recipientUserIds },
        projectId,
      });
      eventPublisher?.publishFireAndForget({
        topic: 'files.space.changed',
        scope: { kind: 'users', userIds: recipientUserIds },
        projectId,
      });

      return reply.code(201).send({
        project: {
          id: projectId,
          code: body.code,
          name: body.name,
          currentStageId: stageId,
          stageName: body.stageName,
          conversationId: links.conversationId,
          fileSpaceRootId: links.fileSpaceRootId,
        },
      });
    }
  );

  // 2. Idempotently ensure Files ProjectSpace + Message Project Group
  typedApp.post(
    '/api/v1/projects/:projectId/ensure-workspace',
    {
      schema: {
        hide: true,
        tags: ['Workflow'],
        params: z.object({ projectId: z.string().trim().min(1).max(128) }),
        body: z.object({ memberUserIds: z.array(z.string().uuid()).max(100).optional() }).optional(),
      },
    },
    async (request, reply) => {
      if (!verifyTrustedOrigin(request, reply, config)) return;
      const session = await auth(request, reply);
      if (!session) return;
      const access = await checkProjectAccess(pool, session.user, request.params.projectId);
      if (access === 'not_found') return sendError(reply, 404, 'NOT_FOUND', 'Project not found', request.id);
      if (access === 'forbidden') return sendError(reply, 403, 'FORBIDDEN', 'No access to project', request.id);

      const proj = await loadProjectMeta(pool, request.params.projectId);
      if (!proj) return sendError(reply, 404, 'NOT_FOUND', 'Project not found', request.id);

      const links = await ensureProjectWorkspaceLinks({
        pool,
        config,
        actor: session.user,
        project: {
          id: proj.id,
          code: proj.code,
          name: proj.name,
          conversationId: proj.conversation_id,
          fileSpaceRootId: proj.file_space_root_id,
        },
        memberUserIds: request.body?.memberUserIds,
      });
      const recipientUserIds = Array.from(
        new Set([session.user.id, ...(request.body?.memberUserIds ?? [])])
      );
      eventPublisher?.publishFireAndForget({
        topic: 'files.space.changed',
        scope: { kind: 'users', userIds: recipientUserIds },
        projectId: proj.id,
      });
      return reply.code(200).send(links);
    }
  );

  // 3. Unified stage collaborative workflow snapshot
  typedApp.get(
    '/api/v1/projects/:projectId/stages/:stageId/workflow',
    {
      schema: {
        hide: true,
        tags: ['Workflow'],
        params: z.object({
          projectId: z.string().trim().min(1).max(128),
          stageId: z.string().trim().min(1).max(128),
        }),
      },
    },
    async (request, reply) => {
      const session = await auth(request, reply);
      if (!session) return;
      const { projectId, stageId } = request.params;
      const access = await checkProjectAccess(pool, session.user, projectId);
      if (access === 'not_found') return sendError(reply, 404, 'NOT_FOUND', 'Project not found', request.id);
      if (access === 'forbidden') return sendError(reply, 403, 'FORBIDDEN', 'No access to project', request.id);

      const [projRes, stageRes, tasksRes, reviewsRes, handoffsRes, deliveriesRes] = await Promise.all([
        pool.query(
          `SELECT id, code, name, type, status, lead_name, current_stage_id, conversation_id, file_space_root_id
           FROM pm_projects WHERE id = $1`,
          [projectId]
        ),
        pool.query(
          `SELECT id, project_id, name, status, start_date, end_date
           FROM pm_stages WHERE id = $1 AND project_id = $2`,
          [stageId, projectId]
        ),
        pool.query(
          `SELECT id, project_id, stage_id, title, discipline, state, role_label, assignee_name,
                  assignee_login, description, checker_name, reviewer_name, attachments,
                  current_submission_batch_id, due_date, updated_at
           FROM pm_tasks WHERE project_id = $1 AND stage_id = $2 ORDER BY updated_at DESC`,
          [projectId, stageId]
        ),
        pool.query(
          `SELECT id, task_id, round, action, actor_user_id, actor_name, comment, attachments, batch_id, created_at
           FROM pm_task_reviews WHERE project_id = $1 AND stage_id = $2 ORDER BY created_at DESC`,
          [projectId, stageId]
        ),
        pool.query(
          `SELECT * FROM pm_handoffs WHERE project_id = $1 AND stage_id = $2 ORDER BY created_at DESC`,
          [projectId, stageId]
        ),
        pool.query(
          `SELECT * FROM pm_delivery_batches WHERE project_id = $1 AND stage_id = $2 ORDER BY created_at DESC`,
          [projectId, stageId]
        ),
      ]);

      const proj = projRes.rows[0];
      const stage = stageRes.rows[0];
      if (!proj || !stage) return sendError(reply, 404, 'NOT_FOUND', 'Project or stage not found', request.id);

      const reviewsByTask = new Map<string, unknown[]>();
      for (const r of reviewsRes.rows) {
        const list = reviewsByTask.get(r.task_id) ?? [];
        list.push(r);
        reviewsByTask.set(r.task_id, list);
      }

      return reply.code(200).send({
        project: {
          id: proj.id,
          code: proj.code,
          name: proj.name,
          type: proj.type,
          status: proj.status,
          leadName: proj.lead_name,
          currentStageId: proj.current_stage_id,
          conversationId: proj.conversation_id,
          fileSpaceRootId: proj.file_space_root_id,
        },
        stage: {
          id: stage.id,
          name: stage.name,
          status: stage.status,
          startDate: stage.start_date instanceof Date ? stage.start_date.toISOString().slice(0, 10) : String(stage.start_date),
          endDate: stage.end_date instanceof Date ? stage.end_date.toISOString().slice(0, 10) : String(stage.end_date),
        },
        tasks: tasksRes.rows.map((t) => ({
          id: t.id,
          projectId: t.project_id,
          stageId: t.stage_id,
          title: t.title,
          discipline: t.discipline,
          state: t.state,
          roleLabel: t.role_label,
          assigneeName: t.assignee_name,
          assigneeLogin: t.assignee_login,
          description: t.description ?? '',
          checkerName: t.checker_name,
          reviewerName: t.reviewer_name,
          attachments: Array.isArray(t.attachments) ? t.attachments : [],
          currentSubmissionBatchId: t.current_submission_batch_id,
          dueDate: t.due_date ? new Date(t.due_date).toISOString() : null,
          updatedAt: new Date(t.updated_at).toISOString(),
          reviews: reviewsByTask.get(t.id) ?? [],
        })),
        handoffs: handoffsRes.rows.map((h) => ({
          id: h.id,
          projectId: h.project_id,
          stageId: h.stage_id,
          title: h.title,
          fromDiscipline: h.from_discipline,
          toDiscipline: h.to_discipline,
          senderName: h.sender_name,
          receiverUserId: h.receiver_user_id,
          receiverName: h.receiver_name,
          description: h.description ?? '',
          status: h.status,
          attachments: Array.isArray(h.attachments) ? h.attachments : [],
          batchId: h.batch_id,
          decisionNote: h.decision_note ?? '',
          decidedByName: h.decided_by_name,
          decidedAt: h.decided_at ? new Date(h.decided_at).toISOString() : null,
          conversationId: h.conversation_id,
          messageId: h.message_id,
          createdAt: new Date(h.created_at).toISOString(),
        })),
        deliveries: deliveriesRes.rows.map((d) => ({
          id: d.id,
          projectId: d.project_id,
          stageId: d.stage_id,
          title: d.title,
          summary: d.summary ?? '',
          status: d.status,
          taskIds: Array.isArray(d.task_ids) ? d.task_ids : [],
          attachments: Array.isArray(d.attachments) ? d.attachments : [],
          createdByName: d.created_by_name,
          archivedAt: d.archived_at ? new Date(d.archived_at).toISOString() : null,
          conversationId: d.conversation_id,
          messageId: d.message_id,
          createdAt: new Date(d.created_at).toISOString(),
        })),
      });
    }
  );

  registerWorkflowTaskRoutes(app, pool, config, platformClient, tokenCache, eventPublisher);
  registerWorkflowHandoffAndDeliveryRoutes(app, pool, config, platformClient, tokenCache);
}
