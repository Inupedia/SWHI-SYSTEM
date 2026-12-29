import type {
  AiMutationCommitResponse,
  MessageCard,
  MessageItem,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import type { MessageApiConfig } from '../config/env.js';
import {
  commitPlanViaPlatformBroker,
  mergeCommittedPlanIntoMessage,
  mergeFailedPlanIntoMessage,
  validateAgentCallbackTarget,
} from './agent-card-builders.js';
import { hasSharedConversationAudienceChanged } from './agent-context-builder.js';
import { mapMessageRow, type MessageRow } from './message-helpers.js';

const inflightPlanCommits = new Set<string>();

export async function runMessageAgentCallback(params: {
  pool: Pool;
  config: MessageApiConfig;
  conversationId: string;
  messageId: string;
  actorUserId: string;
  platformBusinessSessionId?: string;
  planToken: string;
  fetchImpl?: typeof fetch;
  persistMergedState: (args: {
    projectId: string | null;
    existingRow: MessageRow;
    buildMerged: (freshMsg: MessageItem) => {
      card: MessageCard | null;
      metadata: Record<string, unknown>;
    };
    fallbackLabel: string;
    payloadFlag: Record<string, boolean>;
  }) => Promise<MessageItem>;
}): Promise<
  | { ok: true; item: MessageItem; commit: AiMutationCommitResponse }
  | { ok: false; statusCode: number; code: string; message: string }
> {
  const {
    pool,
    config,
    conversationId,
    messageId,
    actorUserId,
    planToken,
    fetchImpl,
    persistMergedState,
  } = params;

  const memberCheck = await pool.query(
    `SELECT 1 FROM msg_conversation_members WHERE conversation_id = $1 AND user_id = $2`,
    [conversationId, actorUserId]
  );
  if (memberCheck.rows.length === 0) {
    return { ok: false, statusCode: 403, code: 'FORBIDDEN', message: '无权访问该会话' };
  }

  const msgRes = await pool.query<MessageRow>(
    `SELECT * FROM msg_messages WHERE id = $1 AND conversation_id = $2`,
    [messageId, conversationId]
  );
  const existingRow = msgRes.rows[0];
  if (!existingRow || existingRow.recalled_at) {
    return { ok: false, statusCode: 404, code: 'MESSAGE_NOT_FOUND', message: '目标智能体消息不存在' };
  }
  const existingMsg = mapMessageRow(existingRow);
  const targetErr = validateAgentCallbackTarget({
    card: existingMsg.card,
    metadata: existingMsg.metadata,
    actorUserId,
    planToken,
  });
  if (targetErr) return targetErr;

  const lockKey = `${messageId}:${planToken}`;
  if (inflightPlanCommits.has(lockKey)) {
    return {
      ok: false,
      statusCode: 409,
      code: 'PLAN_COMMIT_IN_PROGRESS',
      message: '该变更方案正在执行中，请稍候',
    };
  }

  inflightPlanCommits.add(lockKey);
  try {
    const convRes = await pool.query<{ project_id: string | null }>(
      `SELECT project_id FROM msg_conversations WHERE id = $1`,
      [conversationId]
    );
    const projectId = convRes.rows[0]?.project_id ?? null;

    const existingMeta = (existingMsg.metadata ?? {}) as Record<string, unknown>;
    const snap = existingMeta.teamAudienceSnapshot as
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
        await persistMergedState({
          projectId,
          existingRow,
          buildMerged: (freshMsg) => {
            const freshBoard = freshMsg.card?.collabBoard;
            const sanitizedBoard = freshBoard
              ? {
                  ...freshBoard,
                  status: 'circuit_broken' as const,
                  pendingPlanToken: null,
                  pendingQuestion: null,
                  synthesisMarkdown: null,
                  errorMessage: '等待审批期间群成员发生变更，已自动熔断并禁止提交变更方案',
                  tasks: freshBoard.tasks.map((t) => ({
                    ...t,
                    summary: null,
                    planToken: null,
                    questionPrompt: null,
                    humanAnswer: null,
                  })),
                }
              : undefined;
            const nextMeta: Record<string, unknown> = {
              ...(freshMsg.metadata ?? {}),
              audienceChangedAborted: true,
              toolOutputs: [],
              toolSteps: [],
            };
            return {
              card: freshMsg.card
                ? {
                    ...freshMsg.card,
                    statusLabel: '成员变更已熔断',
                    statusTone: 'danger',
                    actions: undefined,
                    ...(sanitizedBoard ? { collabBoard: sanitizedBoard } : {}),
                    updatedAt: new Date().toISOString(),
                  }
                : null,
              metadata: nextMeta,
            };
          },
          fallbackLabel: '[成员变更已熔断]',
          payloadFlag: { audienceChangedAborted: true },
        }).catch(() => {});
        return {
          ok: false,
          statusCode: 409,
          code: 'AUDIENCE_CHANGED_CIRCUIT_BROKEN',
          message: '群聊成员已发生变更，该协作方案已自动熔断禁止提交',
        };
      }
    }

    const brokerRes = await commitPlanViaPlatformBroker({
      config,
      actorUserId,
      planToken,
      platformBusinessSessionId: params.platformBusinessSessionId,
      fetchImpl,
    });
    if (!brokerRes.ok) {
      if (
        brokerRes.code !== 'PLAN_ALREADY_COMMITTED' &&
        brokerRes.code !== 'PLAN_COMMIT_IN_PROGRESS'
      ) {
        const failStatus = brokerRes.statusCode >= 500 ? 'unverified' : 'failed';
        await persistMergedState({
          projectId,
          existingRow,
          buildMerged: (freshMsg) =>
            mergeFailedPlanIntoMessage({
              currentCard: freshMsg.card,
              currentMetadata: freshMsg.metadata ?? {},
              planToken,
              status: failStatus,
              summary: brokerRes.message,
            }),
          fallbackLabel: '[智能体执行失败]',
          payloadFlag: { agentCallbackFailed: true },
        }).catch(() => {});
      }
      return brokerRes;
    }

    const updatedItem = await persistMergedState({
      projectId,
      existingRow,
      buildMerged: (freshMsg) =>
        mergeCommittedPlanIntoMessage({
          currentCard: freshMsg.card,
          currentMetadata: freshMsg.metadata ?? {},
          planToken,
          commitResult: brokerRes.data,
        }),
      fallbackLabel: '[智能体已执行]',
      payloadFlag: { agentCallbackCommitted: true },
    });
    return { ok: true, item: updatedItem, commit: brokerRes.data };
  } finally {
    inflightPlanCommits.delete(lockKey);
  }
}
