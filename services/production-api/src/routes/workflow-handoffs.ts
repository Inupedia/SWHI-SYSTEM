import { randomUUID } from 'node:crypto';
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
import { publishWorkflowCard } from '../message-bridge/client.js';
import {
  buildDeliveryCard,
  buildHandoffCard,
  commitWorkflowFiles,
  CreateDeliveryBodySchema,
  CreateHandoffBodySchema,
  DecideHandoffBodySchema,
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

export function registerWorkflowHandoffAndDeliveryRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: ProductionApiConfig,
  platformClient: PlatformAuthClient,
  tokenCache: UpstreamTokenCache
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const auth = (request: FastifyRequest, reply: FastifyReply) =>
    requireBusinessSession(request, reply, pool, config, platformClient, {
      onSessionInvalidated: (sid) => tokenCache.deleteBySession(sid),
    });

  // Create cross-discipline handoff (locks submission files + posts card to project group)
  typedApp.post(
    '/api/v1/projects/:projectId/stages/:stageId/handoffs',
    {
      schema: {
        hide: true,
        tags: ['Workflow'],
        params: z.object({
          projectId: z.string().trim().min(1).max(128),
          stageId: z.string().trim().min(1).max(128),
        }),
        body: CreateHandoffBodySchema,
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

      const handoffId = randomUUID();
      let committed: Awaited<ReturnType<typeof commitWorkflowFiles>>;
      try {
        committed = await commitWorkflowFiles({
          pool,
          config,
          session,
          platformClient,
          tokenCache,
          businessType: 'pm.handoff.submission',
          businessId: handoffId,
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

      let messageId: string | null = null;
      if (proj.conversation_id) {
        const posted = await publishWorkflowCard(config, {
          conversationId: proj.conversation_id,
          senderUserId: session.user.id,
          senderLogin: session.user.login,
          senderRoles: session.user.roles,
          senderDisplayName: session.user.displayName,
          cardKey: `pm:handoff:${handoffId}`,
          body: `【跨专业提资】${request.body.fromDiscipline} → ${request.body.toDiscipline}：${request.body.title}`,
          attachments: committed.fileRefs,
          mentions: request.body.receiverUserId
            ? [
                {
                  v: 1,
                  type: 'user',
                  id: request.body.receiverUserId,
                  provider: 'system.platform',
                  label: request.body.receiverName,
                },
              ]
            : [],
          card: buildHandoffCard({
            projectId,
            stageId,
            handoffId,
            title: request.body.title,
            fromDiscipline: request.body.fromDiscipline,
            toDiscipline: request.body.toDiscipline,
            senderName: session.user.displayName,
            receiverName: request.body.receiverName,
            status: 'sent',
            primaryFile: committed.fileRefs[0],
          }),
        });
        messageId = posted?.messageId ?? null;
      }

      await pool.query(
        `INSERT INTO pm_handoffs
           (id, project_id, stage_id, title, from_discipline, to_discipline,
            sender_user_id, sender_name, receiver_user_id, receiver_name,
            description, status, attachments, batch_id, conversation_id, message_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'sent', $12::jsonb, $13, $14, $15)`,
        [
          handoffId,
          projectId,
          stageId,
          request.body.title,
          request.body.fromDiscipline,
          request.body.toDiscipline,
          session.user.id,
          session.user.displayName,
          request.body.receiverUserId ?? null,
          request.body.receiverName,
          request.body.description,
          JSON.stringify(request.body.attachments),
          committed.batchId,
          proj.conversation_id,
          messageId,
        ]
      );

      return reply.code(201).send({
        id: handoffId,
        status: 'sent',
        batchId: committed.batchId,
        conversationId: proj.conversation_id,
        messageId,
      });
    }
  );

  // Accept or reject a cross-discipline handoff (updates group card in place)
  typedApp.post(
    '/api/v1/handoffs/:handoffId/decide',
    {
      schema: {
        hide: true,
        tags: ['Workflow'],
        params: z.object({ handoffId: z.string().uuid() }),
        body: DecideHandoffBodySchema,
      },
    },
    async (request, reply) => {
      if (!verifyTrustedOrigin(request, reply, config)) return;
      const session = await auth(request, reply);
      if (!session) return;

      const hRes = await pool.query(`SELECT * FROM pm_handoffs WHERE id = $1`, [request.params.handoffId]);
      const h = hRes.rows[0];
      if (!h) return sendError(reply, 404, 'NOT_FOUND', 'Handoff not found', request.id);
      if ((await checkProjectAccess(pool, session.user, h.project_id)) !== 'ok') {
        return sendError(reply, 403, 'FORBIDDEN', 'No access to project', request.id);
      }

      await pool.query(
        `UPDATE pm_handoffs
         SET status = $2, decision_note = $3, decided_by_user_id = $4, decided_by_name = $5,
             decided_at = now(), updated_at = now()
         WHERE id = $1`,
        [h.id, request.body.decision, request.body.note, session.user.id, session.user.displayName]
      );

      const primaryFile = Array.isArray(h.attachments) ? h.attachments[0]?.ref : undefined;
      if (h.conversation_id) {
        await publishWorkflowCard(config, {
          conversationId: h.conversation_id,
          senderUserId: session.user.id,
          senderLogin: session.user.login,
          senderRoles: session.user.roles,
          senderDisplayName: session.user.displayName,
          cardKey: `pm:handoff:${h.id}`,
          body: `【跨专业提资】${h.title} 已由 ${session.user.displayName} ${request.body.decision === 'accepted' ? '确认接收' : '退回修改'}`,
          card: buildHandoffCard({
            projectId: h.project_id,
            stageId: h.stage_id,
            handoffId: h.id,
            title: h.title,
            fromDiscipline: h.from_discipline,
            toDiscipline: h.to_discipline,
            senderName: h.sender_name,
            receiverName: h.receiver_name,
            status: request.body.decision,
            decisionNote: request.body.note,
            primaryFile,
          }),
        });
      }

      return reply.code(200).send({ id: h.id, status: request.body.decision });
    }
  );

  // Delivery & archive batch
  typedApp.post(
    '/api/v1/projects/:projectId/stages/:stageId/deliveries',
    {
      schema: {
        hide: true,
        tags: ['Workflow'],
        params: z.object({
          projectId: z.string().trim().min(1).max(128),
          stageId: z.string().trim().min(1).max(128),
        }),
        body: CreateDeliveryBodySchema,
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

      const deliveryId = randomUUID();
      const combinedAttachments = [...request.body.attachments];
      if (request.body.taskIds.length > 0) {
        const tRes = await pool.query<{ attachments: unknown }>(
          `SELECT attachments FROM pm_tasks WHERE project_id = $1 AND stage_id = $2 AND id = ANY($3::text[])`,
          [projectId, stageId, request.body.taskIds]
        );
        for (const row of tRes.rows) {
          if (Array.isArray(row.attachments)) {
            for (const att of row.attachments) {
              if (att && typeof att === 'object' && 'ref' in att) {
                combinedAttachments.push(att as (typeof combinedAttachments)[number]);
              }
            }
          }
        }
      }

      if (combinedAttachments.length > 0) {
        try {
          await commitWorkflowFiles({
            pool,
            config,
            session,
            platformClient,
            tokenCache,
            businessType: 'pm.delivery.archive',
            businessId: deliveryId,
            projectId: proj.id,
            projectName: proj.name,
            projectCode: proj.code,
            purpose: 'submission',
            attachments: combinedAttachments.slice(0, 50),
            requestId: request.id,
          });
        } catch (err) {
          if (err instanceof AttachmentLinkCommitError) {
            return sendError(reply, 502, err.code, err.message, request.id);
          }
          throw err;
        }
      }

      let messageId: string | null = null;
      if (proj.conversation_id) {
        const posted = await publishWorkflowCard(config, {
          conversationId: proj.conversation_id,
          senderUserId: session.user.id,
          senderLogin: session.user.login,
          senderRoles: session.user.roles,
          senderDisplayName: session.user.displayName,
          cardKey: `pm:delivery:${deliveryId}`,
          body: `【成果交付归档】${request.body.title} 已完成归档`,
          card: buildDeliveryCard({
            projectId,
            stageId,
            deliveryId,
            title: request.body.title,
            summary: request.body.summary,
            actorName: session.user.displayName,
            fileCount: combinedAttachments.length,
            taskCount: request.body.taskIds.length,
          }),
        });
        messageId = posted?.messageId ?? null;
      }

      const status = request.body.archiveNow ? 'archived' : 'draft';
      await pool.query(
        `INSERT INTO pm_delivery_batches
           (id, project_id, stage_id, title, summary, status, task_ids, attachments,
            created_by_user_id, created_by_name, archived_at, conversation_id, message_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11, $12, $13)`,
        [
          deliveryId,
          projectId,
          stageId,
          request.body.title,
          request.body.summary,
          status,
          JSON.stringify(request.body.taskIds),
          JSON.stringify(combinedAttachments),
          session.user.id,
          session.user.displayName,
          status === 'archived' ? new Date().toISOString() : null,
          proj.conversation_id,
          messageId,
        ]
      );

      if (status === 'archived') {
        await pool.query(
          `UPDATE pm_milestones SET done = true WHERE project_id = $1 AND stage_id = $2`,
          [projectId, stageId]
        );
      }

      return reply.code(201).send({
        id: deliveryId,
        status,
        fileCount: combinedAttachments.length,
        conversationId: proj.conversation_id,
        messageId,
      });
    }
  );
}
