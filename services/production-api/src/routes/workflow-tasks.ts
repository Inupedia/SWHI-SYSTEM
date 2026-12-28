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
import { AttachmentLinkCommitError } from '../files-bridge/commit-links.js';
import {
  publishWorkflowCard,
  syncProjectPrincipalsToFileApi,
} from '../message-bridge/client.js';
import {
  buildTaskWorkflowCard,
  commitWorkflowFiles,
  CreateTaskBodySchema,
  ReviewDecisionBodySchema,
  SubmitTaskReviewBodySchema,
} from './workflow-helpers.js';

interface ProjectMetaRow {
  id: string;
  code: string;
  name: string;
  conversation_id: string | null;
}

async function loadProjectMeta(pool: Pool, projectId: string): Promise<ProjectMetaRow | null> {
  const res = await pool.query<ProjectMetaRow>(
    `SELECT id, code, name, conversation_id FROM pm_projects WHERE id = $1`,
    [projectId]
  );
  return res.rows[0] ?? null;
}

export function registerWorkflowTaskRoutes(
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

  // Create & dispatch a design task
  typedApp.post(
    '/api/v1/projects/:projectId/stages/:stageId/tasks',
    {
      schema: {
        hide: true,
        tags: ['Workflow'],
        params: z.object({
          projectId: z.string().trim().min(1).max(128),
          stageId: z.string().trim().min(1).max(128),
        }),
        body: CreateTaskBodySchema,
      },
    },
    async (request, reply) => {
      if (!verifyTrustedOrigin(request, reply, config)) return;
      const session = await auth(request, reply);
      if (!session) return;
      const { projectId, stageId } = request.params;
      if ((await checkProjectAccess(pool, session.user, projectId)) !== 'ok') {
        return sendError(reply, 403, 'FORBIDDEN', 'No access to project', request.id);
      }
      const proj = await loadProjectMeta(pool, projectId);
      if (!proj) return sendError(reply, 404, 'NOT_FOUND', 'Project not found', request.id);

      const taskId = `tsk-${randomUUID().slice(0, 8)}`;
      const body = request.body;
      const assigneeName = body.assigneeName ?? session.user.displayName;
      const assigneeLogin = body.assigneeLogin ?? session.user.login;

      await pool.query(
        `INSERT INTO pm_tasks
           (id, project_id, stage_id, title, discipline, state, role_label, assignee_name, assignee_login,
            description, designer_user_id, checker_user_id, checker_name, reviewer_user_id, reviewer_name,
            due_date, created_by_user_id, updated_at)
         VALUES ($1, $2, $3, $4, $5, '设计中', $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, now())`,
        [
          taskId,
          projectId,
          stageId,
          body.title,
          body.discipline,
          body.roleLabel,
          assigneeName,
          assigneeLogin,
          body.description,
          body.designerUserId ?? session.user.id,
          body.checkerUserId ?? null,
          body.checkerName ?? session.user.displayName,
          body.reviewerUserId ?? null,
          body.reviewerName ?? session.user.displayName,
          body.dueDate ?? new Date(Date.now() + 7 * 86_400_000).toISOString(),
          session.user.id,
        ]
      );

      const designerId = body.designerUserId ?? session.user.id;
      const roleSyncTuples = [
        {
          principalType: 'project_role' as const,
          principalId: `${projectId}#member`,
          userId: designerId,
          visibleFromSeq: 0,
          active: true,
        },
        {
          principalType: 'project_role' as const,
          principalId: `${projectId}#discipline:${body.discipline}`,
          userId: designerId,
          visibleFromSeq: 0,
          active: true,
        },
      ];
      if (body.checkerUserId) {
        roleSyncTuples.push(
          {
            principalType: 'project_role',
            principalId: `${projectId}#member`,
            userId: body.checkerUserId,
            visibleFromSeq: 0,
            active: true,
          },
          {
            principalType: 'project_role',
            principalId: `${projectId}#checker`,
            userId: body.checkerUserId,
            visibleFromSeq: 0,
            active: true,
          }
        );
      }
      if (body.reviewerUserId) {
        roleSyncTuples.push(
          {
            principalType: 'project_role',
            principalId: `${projectId}#member`,
            userId: body.reviewerUserId,
            visibleFromSeq: 0,
            active: true,
          },
          {
            principalType: 'project_role',
            principalId: `${projectId}#reviewer`,
            userId: body.reviewerUserId,
            visibleFromSeq: 0,
            active: true,
          }
        );
      }
      await syncProjectPrincipalsToFileApi(config, roleSyncTuples);

      if (proj.conversation_id) {
        await publishWorkflowCard(config, {
          conversationId: proj.conversation_id,
          senderUserId: session.user.id,
          senderLogin: session.user.login,
          senderRoles: session.user.roles,
          senderDisplayName: session.user.displayName,
          cardKey: `pm:task:${taskId}`,
          body: `派发${body.discipline}设计任务：${body.title}（设计人：${assigneeName}）`,
          card: buildTaskWorkflowCard({
            kind: 'task_assigned',
            projectId,
            stageId,
            taskId,
            title: body.title,
            discipline: body.discipline,
            state: '设计中',
            assigneeName,
            actorName: session.user.displayName,
          }),
        });
      }

      const taskParticipantIds = Array.from(
        new Set(
          [session.user.id, designerId, body.checkerUserId, body.reviewerUserId].filter(
            (id): id is string => Boolean(id)
          )
        )
      );
      eventPublisher?.publishFireAndForget({
        topic: 'pm.task.changed',
        scope: { kind: 'users', userIds: taskParticipantIds },
        projectId,
      });
      eventPublisher?.publishFireAndForget({
        topic: 'todos.changed',
        scope: { kind: 'users', userIds: taskParticipantIds },
        projectId,
      });

      return reply.code(201).send({ id: taskId, state: '设计中' });
    }
  );

  // Submit design deliverable for checking
  typedApp.post(
    '/api/v1/tasks/:taskId/submit-review',
    {
      schema: {
        hide: true,
        tags: ['Workflow'],
        params: z.object({ taskId: z.string().trim().min(1).max(128) }),
        body: SubmitTaskReviewBodySchema,
      },
    },
    async (request, reply) => {
      if (!verifyTrustedOrigin(request, reply, config)) return;
      const session = await auth(request, reply);
      if (!session) return;

      const taskRes = await pool.query<{
        id: string;
        project_id: string;
        stage_id: string;
        title: string;
        discipline: string;
        assignee_name: string;
        designer_user_id?: string | null;
        checker_user_id?: string | null;
        reviewer_user_id?: string | null;
        created_by_user_id?: string | null;
      }>(
        `SELECT id, project_id, stage_id, title, discipline, assignee_name,
                designer_user_id, checker_user_id, reviewer_user_id, created_by_user_id
         FROM pm_tasks WHERE id = $1`,
        [request.params.taskId]
      );
      const task = taskRes.rows[0];
      if (!task) return sendError(reply, 404, 'NOT_FOUND', 'Task not found', request.id);
      if ((await checkProjectAccess(pool, session.user, task.project_id)) !== 'ok') {
        return sendError(reply, 403, 'FORBIDDEN', 'No access to project', request.id);
      }
      const proj = await loadProjectMeta(pool, task.project_id);
      if (!proj) return sendError(reply, 404, 'NOT_FOUND', 'Project not found', request.id);

      let committed: Awaited<ReturnType<typeof commitWorkflowFiles>>;
      try {
        committed = await commitWorkflowFiles({
          pool,
          config,
          session,
          platformClient,
          tokenCache,
          businessType: 'pm.task.submission',
          businessId: task.id,
          projectId: proj.id,
          projectName: proj.name,
          projectCode: proj.code,
          purpose: 'submission',
          attachments: request.body.attachments,
          requestId: request.id,
        });
      } catch (err) {
        if (err instanceof AttachmentLinkCommitError) {
          return sendError(reply, 502, err.code, err.message, request.id);
        }
        throw err;
      }

      const roundRes = await pool.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM pm_task_reviews WHERE task_id = $1 AND action = 'submit'`,
        [task.id]
      );
      const round = Number(roundRes.rows[0]?.cnt ?? 0) + 1;

      await pool.query(
        `UPDATE pm_tasks
         SET state = '校核中', attachments = $2::jsonb,
             current_submission_batch_id = COALESCE($3, current_submission_batch_id), updated_at = now()
         WHERE id = $1`,
        [task.id, JSON.stringify(request.body.attachments), committed.batchId]
      );
      await pool.query(
        `INSERT INTO pm_task_reviews
           (task_id, project_id, stage_id, round, action, actor_user_id, actor_name, comment, attachments, batch_id)
         VALUES ($1, $2, $3, $4, 'submit', $5, $6, $7, $8::jsonb, $9)`,
        [
          task.id,
          task.project_id,
          task.stage_id,
          round,
          session.user.id,
          session.user.displayName,
          request.body.comment,
          JSON.stringify(request.body.attachments),
          committed.batchId,
        ]
      );

      if (proj.conversation_id) {
        await publishWorkflowCard(config, {
          conversationId: proj.conversation_id,
          senderUserId: session.user.id,
          senderLogin: session.user.login,
          senderRoles: session.user.roles,
          senderDisplayName: session.user.displayName,
          cardKey: `pm:task:${task.id}`,
          body: `${session.user.displayName} 提交了「${task.title}」第 ${round} 版成果送校核`,
          attachments: committed.fileRefs,
          card: buildTaskWorkflowCard({
            kind: 'review_updated',
            projectId: task.project_id,
            stageId: task.stage_id,
            taskId: task.id,
            title: task.title,
            discipline: task.discipline,
            state: '校核中',
            assigneeName: task.assignee_name,
            actorName: session.user.displayName,
            comment: request.body.comment || `第 ${round} 轮成果已锁定版本并提交校核`,
            primaryFile: committed.fileRefs[0],
          }),
        });
      }

      const submitParticipantIds = Array.from(
        new Set(
          [
            session.user.id,
            task.designer_user_id,
            task.checker_user_id,
            task.reviewer_user_id,
            task.created_by_user_id,
          ].filter((id): id is string => Boolean(id))
        )
      );
      eventPublisher?.publishFireAndForget({
        topic: 'pm.task.changed',
        scope: { kind: 'users', userIds: submitParticipantIds },
        projectId: task.project_id,
      });
      eventPublisher?.publishFireAndForget({
        topic: 'todos.changed',
        scope: { kind: 'users', userIds: submitParticipantIds },
        projectId: task.project_id,
      });

      return reply.code(200).send({ taskId: task.id, state: '校核中', round, batchId: committed.batchId });
    }
  );

  // Checker / Reviewer decision
  typedApp.post(
    '/api/v1/tasks/:taskId/review-decision',
    {
      schema: {
        hide: true,
        tags: ['Workflow'],
        params: z.object({ taskId: z.string().trim().min(1).max(128) }),
        body: ReviewDecisionBodySchema,
      },
    },
    async (request, reply) => {
      if (!verifyTrustedOrigin(request, reply, config)) return;
      const session = await auth(request, reply);
      if (!session) return;

      const taskRes = await pool.query<{
        id: string;
        project_id: string;
        stage_id: string;
        title: string;
        discipline: string;
        assignee_name: string;
        attachments: Array<{ ref: z.infer<typeof SubmitTaskReviewBodySchema>['attachments'][number]['ref'] }>;
        current_submission_batch_id: string | null;
        designer_user_id?: string | null;
        checker_user_id?: string | null;
        reviewer_user_id?: string | null;
        created_by_user_id?: string | null;
      }>(
        `SELECT id, project_id, stage_id, title, discipline, assignee_name, attachments, current_submission_batch_id,
                designer_user_id, checker_user_id, reviewer_user_id, created_by_user_id
         FROM pm_tasks WHERE id = $1`,
        [request.params.taskId]
      );
      const task = taskRes.rows[0];
      if (!task) return sendError(reply, 404, 'NOT_FOUND', 'Task not found', request.id);
      if ((await checkProjectAccess(pool, session.user, task.project_id)) !== 'ok') {
        return sendError(reply, 403, 'FORBIDDEN', 'No access to project', request.id);
      }
      const proj = await loadProjectMeta(pool, task.project_id);
      if (!proj) return sendError(reply, 404, 'NOT_FOUND', 'Project not found', request.id);

      const { stage, decision, comment } = request.body;
      const action = `${stage}_${decision}` as 'check_pass' | 'check_reject' | 'review_pass' | 'review_reject';
      const nextState = decision === 'reject' ? '整改中' : stage === 'check' ? '审查中' : '已完成';
      const roundRes = await pool.query<{ max_round: string | null }>(
        `SELECT COALESCE(MAX(round), 1)::text AS max_round FROM pm_task_reviews WHERE task_id = $1`,
        [task.id]
      );
      const round = Number(roundRes.rows[0]?.max_round ?? 1);

      await pool.query(`UPDATE pm_tasks SET state = $2, updated_at = now() WHERE id = $1`, [task.id, nextState]);
      await pool.query(
        `INSERT INTO pm_task_reviews
           (task_id, project_id, stage_id, round, action, actor_user_id, actor_name, comment, batch_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          task.id,
          task.project_id,
          task.stage_id,
          round,
          action,
          session.user.id,
          session.user.displayName,
          comment,
          task.current_submission_batch_id,
        ]
      );

      const primaryFile = Array.isArray(task.attachments) ? task.attachments[0]?.ref : undefined;

      if (proj.conversation_id) {
        await publishWorkflowCard(config, {
          conversationId: proj.conversation_id,
          senderUserId: session.user.id,
          senderLogin: session.user.login,
          senderRoles: session.user.roles,
          senderDisplayName: session.user.displayName,
          cardKey: `pm:task:${task.id}`,
          body: `${session.user.displayName} 完成「${task.title}」${stage === 'check' ? '校核' : '审查'}：${nextState}`,
          card: buildTaskWorkflowCard({
            kind: 'review_updated',
            projectId: task.project_id,
            stageId: task.stage_id,
            taskId: task.id,
            title: task.title,
            discipline: task.discipline,
            state: nextState,
            assigneeName: task.assignee_name,
            actorName: session.user.displayName,
            comment: comment || `${stage === 'check' ? '校核' : '审查'}${decision === 'pass' ? '通过' : '退回整改'}`,
            primaryFile,
          }),
        });
      }

      const reviewParticipantIds = Array.from(
        new Set(
          [
            session.user.id,
            task.designer_user_id,
            task.checker_user_id,
            task.reviewer_user_id,
            task.created_by_user_id,
          ].filter((id): id is string => Boolean(id))
        )
      );
      eventPublisher?.publishFireAndForget({
        topic: 'pm.task.changed',
        scope: { kind: 'users', userIds: reviewParticipantIds },
        projectId: task.project_id,
      });
      eventPublisher?.publishFireAndForget({
        topic: 'todos.changed',
        scope: { kind: 'users', userIds: reviewParticipantIds },
        projectId: task.project_id,
      });

      return reply.code(200).send({ taskId: task.id, state: nextState, action });
    }
  );
}
