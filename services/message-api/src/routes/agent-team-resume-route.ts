import {
  AiInternalClientError,
  type AiInternalClient,
} from '@swhi/service-kit';
import type { AiCollabTaskBoardPayload } from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { requireMessageSession, sendError } from '../auth/session.js';
import type { MessageApiConfig } from '../config/env.js';
import type { MessageEventBus } from '../events/bus.js';
import { buildMessageAiClient } from './agent-catalog-resolver.js';
import { hasSharedConversationAudienceChanged } from './agent-context-builder.js';
import { updateExistingAgentCardMessage } from './agent-runtime.js';
import {
  buildCollabMessageBody,
  buildCollabTaskBoardMessageCard,
} from './agent-team-runtime.js';
import { mapMessageRow, type MessageRow } from './message-helpers.js';

export function registerAgentTeamResumeRoute(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig,
  platformClient: PlatformAuthClient,
  eventBus: MessageEventBus,
  aiClientOverride?: AiInternalClient
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/conversations/:id/messages/:messageId/team-resume',
    {
      schema: {
        params: z.object({
          id: z.string().uuid(),
          messageId: z.string().uuid(),
        }),
        body: z
          .object({
            humanAnswer: z.string().trim().min(1).max(1000).optional(),
            committedPlanToken: z.string().trim().min(1).max(4096).optional(),
          })
          .refine(
            (v) => Boolean(v.humanAnswer || v.committedPlanToken),
            'humanAnswer or committedPlanToken is required'
          ),
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, true, platformClient);
      if (!session) return;

      const conversationId = request.params.id;
      const messageId = request.params.messageId;
      const memberCheck = await pool.query(
        `SELECT 1 FROM msg_conversation_members WHERE conversation_id = $1 AND user_id = $2`,
        [conversationId, session.userId]
      );
      if (memberCheck.rows.length === 0) {
        return sendError(reply, 403, 'FORBIDDEN', '无权访问该会话', request.id);
      }

      const msgRes = await pool.query<MessageRow>(
        `SELECT * FROM msg_messages WHERE id = $1 AND conversation_id = $2`,
        [messageId, conversationId]
      );
      const row = msgRes.rows[0];
      if (!row || row.recalled_at) {
        return sendError(reply, 404, 'MESSAGE_NOT_FOUND', '协作任务卡消息不存在', request.id);
      }
      const existingMsg = mapMessageRow(row);
      const board = existingMsg.card?.collabBoard;
      const meta = (existingMsg.metadata ?? {}) as Record<string, unknown>;
      const teamRunId =
        board?.teamRunId ?? (typeof meta.teamRunId === 'string' ? meta.teamRunId : '');
      if (!board || !teamRunId) {
        return sendError(reply, 400, 'NOT_TEAM_CARD', '目标消息不是可恢复的多智能体协作任务卡', request.id);
      }

      const convRes = await pool.query<{
        project_id: string | null;
        kind?: 'direct' | 'group' | 'project' | 'department';
      }>(`SELECT project_id, kind FROM msg_conversations WHERE id = $1`, [conversationId]);
      const conv = convRes.rows[0];
      const projectId = conv?.project_id ?? null;

      const snap = meta.teamAudienceSnapshot as
        | { snapshotMemberIds?: string[]; effectiveMinSeq?: number }
        | undefined;
      if (
        snap &&
        Array.isArray(snap.snapshotMemberIds) &&
        typeof snap.effectiveMinSeq === 'number'
      ) {
        const changed = await hasSharedConversationAudienceChanged({
          pool,
          conversationId,
          snapshotMemberIds: snap.snapshotMemberIds,
          effectiveMinSeq: snap.effectiveMinSeq,
        });
        if (changed) {
          const brokenBoard: AiCollabTaskBoardPayload = {
            ...board,
            status: 'circuit_broken',
            errorMessage: '等待人工补充/审批期间群成员发生变更，已熔断禁止恢复',
          };
          await updateExistingAgentCardMessage({
            pool,
            eventBus,
            conversationId,
            projectId,
            messageId,
            actorId: session.userId,
            body: '等待人工响应期间群聊成员发生变更，为保障历史可见边界，该协作任务已自动熔断，请重新发起。',
            card: buildCollabTaskBoardMessageCard(brokenBoard),
            metadata: { ...meta, audienceChangedAborted: true },
            status: 'complete',
          });
          return sendError(
            reply,
            409,
            'AUDIENCE_CHANGED_CIRCUIT_BROKEN',
            '群聊成员已变更，协作任务已熔断，请重新发起',
            request.id
          );
        }
      }

      const aiClient = buildMessageAiClient(config, aiClientOverride);
      if (!aiClient || typeof aiClient.resumeAgentTeam !== 'function') {
        return sendError(reply, 503, 'AI_SERVICE_UNAVAILABLE', 'AI 协同服务暂不可用', request.id);
      }

      try {
        const resumed = await aiClient.resumeAgentTeam(
          teamRunId,
          {
            actorUserId: session.userId,
            actorLogin: session.login,
            humanAnswer: request.body.humanAnswer,
            committedPlanToken: request.body.committedPlanToken,
            audienceScope: {
              mode: 'shared',
              conversationKind: conv?.kind ?? 'group',
              projectId,
              memberUserIds: snap?.snapshotMemberIds ?? [],
            },
          },
          session.platformBusinessSessionId
            ? { actorProof: { platformBusinessSessionId: session.platformBusinessSessionId } }
            : undefined
        );

        const prevOutputs = Array.isArray(meta.toolOutputs) ? meta.toolOutputs : [];
        const mergedOutputs = [...prevOutputs, ...resumed.outputs].slice(-12);
        const updated = await updateExistingAgentCardMessage({
          pool,
          eventBus,
          conversationId,
          projectId,
          messageId,
          actorId: session.userId,
          body: buildCollabMessageBody(resumed),
          card: buildCollabTaskBoardMessageCard(resumed.board),
          metadata: {
            ...meta,
            teamRunId: resumed.teamRunId,
            model: resumed.model,
            totalTokens: resumed.usage.totalTokens,
            ...(resumed.steps.length > 0 ? { toolSteps: resumed.steps } : {}),
            ...(mergedOutputs.length > 0 ? { toolOutputs: mergedOutputs } : {}),
          },
          status: 'complete',
        });
        return reply.code(200).send({ item: updated ?? existingMsg });
      } catch (err) {
        const status = err instanceof AiInternalClientError ? err.statusCode : 502;
        const code = err instanceof AiInternalClientError ? err.code : 'TEAM_RESUME_FAILED';
        const message = err instanceof Error ? err.message : '恢复协同任务失败';
        return sendError(reply, status, code, message, request.id);
      }
    }
  );
}
