import { randomUUID } from 'node:crypto';
import {
  AiInternalClientError,
  type AiInternalClient,
} from '@swhi/service-kit';
import type {
  AiActiveWorkspaceContext,
  AiAgentSummary,
  AiCollabTaskBoardPayload,
  AiTeamRunResponse,
  MessageCard,
  MessageItem,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import type { MessageApiConfig } from '../config/env.js';
import type { MessageEventBus } from '../events/bus.js';
import { buildDisabledAgentCard } from './agent-card-builders.js';
import {
  deriveAgentUserId,
  resolveAgentDisplayName,
  type ExtractedMultiAgentTrigger,
} from './agent-catalog-resolver.js';
import {
  buildConversationAgentExecutionContext,
  hasSharedConversationAudienceChanged,
} from './agent-context-builder.js';
import {
  persistAgentReply,
  updateExistingAgentCardMessage,
} from './agent-runtime.js';

function statusMetaForBoard(status: AiCollabTaskBoardPayload['status']): {
  label: string;
  tone: NonNullable<MessageCard['statusTone']>;
} {
  switch (status) {
    case 'running':
      return { label: '多智能体协同中', tone: 'brand' };
    case 'awaiting_human':
      return { label: '待补充说明', tone: 'warning' };
    case 'awaiting_confirmation':
      return { label: '待确认方案', tone: 'warning' };
    case 'succeeded':
      return { label: '协同已完成', tone: 'success' };
    case 'circuit_broken':
      return { label: '成员变更已熔断', tone: 'danger' };
    default:
      return { label: '协同中断', tone: 'danger' };
  }
}

export function buildCollabTaskBoardMessageCard(
  board: AiCollabTaskBoardPayload
): MessageCard {
  const doneCount = board.tasks.filter((t) => t.status === 'succeeded').length;
  const meta = statusMetaForBoard(board.status);
  return {
    kind: 'collab_task_board',
    title: board.goal.slice(0, 160),
    subtitle: `协调专员：${board.coordinatorAgentName} · 进度 ${doneCount}/${board.tasks.length}`,
    statusLabel: meta.label,
    statusTone: meta.tone,
    collabBoard: board,
    updatedAt: new Date().toISOString(),
  };
}

export function buildCollabMessageBody(res: AiTeamRunResponse): string {
  if (res.board.status === 'awaiting_human' && res.board.pendingQuestion) {
    return `**${res.board.pendingQuestion.agentName}** 需要您补充信息后继续执行：\n> ${res.board.pendingQuestion.prompt}`;
  }
  if (res.board.status === 'awaiting_confirmation') {
    return '多智能体协同已生成待确认变更方案，请在下方协作任务卡或方案卡片中确认执行。';
  }
  return (res.board.synthesisMarkdown ?? '').trim() || '多智能体协同任务已完成。';
}

export async function runGroupMultiAgentTurn(params: {
  pool: Pool;
  config: MessageApiConfig;
  eventBus: MessageEventBus;
  aiClient: AiInternalClient | null;
  knownAgents: readonly AiAgentSummary[];
  conversationId: string;
  conversationKind: 'direct' | 'group' | 'project' | 'department';
  conversationTitle: string;
  projectId: string | null;
  visibleFromSeq: number;
  actorUserId: string;
  actorLogin: string;
  platformBusinessSessionId?: string;
  triggerMessage: MessageItem;
  teamTrigger: ExtractedMultiAgentTrigger;
  explicitActiveContext?: AiActiveWorkspaceContext | null;
}): Promise<void> {
  const {
    pool,
    eventBus,
    aiClient,
    knownAgents,
    conversationId,
    conversationKind,
    conversationTitle,
    projectId,
    visibleFromSeq,
    actorUserId,
    actorLogin,
    triggerMessage,
    teamTrigger,
    explicitActiveContext,
  } = params;

  const coordinatorSlug = teamTrigger.coordinatorSlug;
  const agentUserId = deriveAgentUserId(coordinatorSlug);
  const coordinatorName = resolveAgentDisplayName(coordinatorSlug, knownAgents);
  const cardMessageId = randomUUID();

  if (!aiClient || typeof aiClient.runAgentTeam !== 'function') {
    await persistAgentReply({
      pool,
      eventBus,
      conversationId,
      projectId,
      messageId: cardMessageId,
      agentUserId,
      agentDisplayName: coordinatorName,
      body: '当前环境尚未连接支持多智能体协同的 AI 中心服务。',
      replyToMessageId: triggerMessage.id,
      card: buildDisabledAgentCard('AI 中心多智能体协同网关未连接'),
      agentSlug: coordinatorSlug,
      status: 'failed',
    });
    return;
  }

  const execCtx = await buildConversationAgentExecutionContext({
    pool,
    conversationId,
    conversationKind,
    conversationTitle,
    projectId,
    isDirectAgentChat: false,
    visibleFromSeq,
    triggerMessage,
    extractedPrompt: teamTrigger.prompt,
    explicitActiveContext,
  });

  if (execCtx.audienceInvalidatedBeforeStart) {
    await persistAgentReply({
      pool,
      eventBus,
      conversationId,
      projectId,
      messageId: cardMessageId,
      agentUserId,
      agentDisplayName: coordinatorName,
      body: '会话成员在提问后发生变更，触发消息已不在全体成员共享可见窗口内，请重新发起协同任务。',
      replyToMessageId: triggerMessage.id,
      agentSlug: coordinatorSlug,
      extraMetadata: { audienceChangedAborted: true },
    });
    return;
  }

  const placeholderRunId = randomUUID();
  const initialBoard: AiCollabTaskBoardPayload = {
    teamRunId: placeholderRunId,
    coordinatorAgentSlug: coordinatorSlug,
    coordinatorAgentName: coordinatorName,
    goal: teamTrigger.prompt.slice(0, 500),
    status: 'running',
    tasks: teamTrigger.participantSlugs.map((slug, idx) => ({
      taskKey: `T${idx + 1}`,
      title: `${resolveAgentDisplayName(slug, knownAgents)}准备就绪`,
      assignedAgentSlug: slug,
      assignedAgentName: resolveAgentDisplayName(slug, knownAgents),
      dependsOnKeys: [],
      status: idx === 0 ? 'running' : 'pending',
      summary: '正在拆解任务图与校核权限交集…',
    })),
  };

  await persistAgentReply({
    pool,
    eventBus,
    conversationId,
    projectId,
    messageId: cardMessageId,
    agentUserId,
    agentDisplayName: coordinatorName,
    body: '正在协同多个专员智能体拆解任务图并并行处理…',
    replyToMessageId: triggerMessage.id,
    card: buildCollabTaskBoardMessageCard(initialBoard),
    agentSlug: coordinatorSlug,
    extraMetadata: {
      triggerActorUserId: actorUserId,
      teamAudienceSnapshot: {
        snapshotMemberIds: execCtx.snapshotMemberIds,
        effectiveMinSeq: execCtx.effectiveMinSeq,
      },
    },
    status: 'streaming',
  });

  eventBus.publishEphemeral({
    type: 'agent.status',
    conversationId,
    agentId: agentUserId,
    agentDisplayName: coordinatorName,
    phase: 'thinking',
    detail: `${coordinatorName} 正在调度多智能体任务图…`,
  });

  try {
    const teamRes = await aiClient.runAgentTeam(
      {
        conversationId,
        cardMessageId,
        actorUserId,
        actorLogin,
        coordinatorAgentSlug: coordinatorSlug,
        participantAgentSlugs: teamTrigger.participantSlugs,
        goal: teamTrigger.prompt,
        messages: execCtx.chatMessages,
        ...(execCtx.activeContext ? { activeContext: execCtx.activeContext } : {}),
        audienceScope: execCtx.audienceScope,
      },
      params.platformBusinessSessionId
        ? { actorProof: { platformBusinessSessionId: params.platformBusinessSessionId } }
        : undefined
    );

    const audienceChanged = await hasSharedConversationAudienceChanged({
      pool,
      conversationId,
      snapshotMemberIds: execCtx.snapshotMemberIds,
      effectiveMinSeq: execCtx.effectiveMinSeq,
    });

    if (audienceChanged) {
      const brokenBoard: AiCollabTaskBoardPayload = {
        ...teamRes.board,
        status: 'circuit_broken',
        synthesisMarkdown: null,
        errorMessage: '群成员在协同执行期间发生变更，已自动熔断保护历史可见边界',
      };
      await updateExistingAgentCardMessage({
        pool,
        eventBus,
        conversationId,
        projectId,
        messageId: cardMessageId,
        actorId: agentUserId,
        body: '群聊成员在多智能体协同期间发生变更，已自动熔断并阻断结果投递，请重新发起协同任务。',
        card: buildCollabTaskBoardMessageCard(brokenBoard),
        metadata: {
          agentSlug: coordinatorSlug,
          teamRunId: teamRes.teamRunId,
          audienceChangedAborted: true,
        },
        status: 'complete',
      });
      return;
    }

    await updateExistingAgentCardMessage({
      pool,
      eventBus,
      conversationId,
      projectId,
      messageId: cardMessageId,
      actorId: agentUserId,
      body: buildCollabMessageBody(teamRes),
      card: buildCollabTaskBoardMessageCard(teamRes.board),
      metadata: {
        agentSlug: coordinatorSlug,
        teamRunId: teamRes.teamRunId,
        triggerActorUserId: actorUserId,
        model: teamRes.model,
        totalTokens: teamRes.usage.totalTokens,
        ...(teamRes.steps.length > 0 ? { toolSteps: teamRes.steps } : {}),
        ...(teamRes.outputs.length > 0 ? { toolOutputs: teamRes.outputs } : {}),
        teamAudienceSnapshot: {
          snapshotMemberIds: execCtx.snapshotMemberIds,
          effectiveMinSeq: execCtx.effectiveMinSeq,
        },
      },
      status: 'complete',
    });
  } catch (error) {
    const errMsg =
      error instanceof AiInternalClientError
        ? error.message
        : error instanceof Error
          ? error.message
          : '多智能体协同执行失败';
    const failedBoard: AiCollabTaskBoardPayload = {
      ...initialBoard,
      status: 'failed',
      errorMessage: errMsg.slice(0, 360),
      tasks: initialBoard.tasks.map((t) => ({ ...t, status: 'failed', summary: errMsg.slice(0, 200) })),
    };
    await updateExistingAgentCardMessage({
      pool,
      eventBus,
      conversationId,
      projectId,
      messageId: cardMessageId,
      actorId: agentUserId,
      body: `多智能体协同未完成：${errMsg}`,
      card: buildCollabTaskBoardMessageCard(failedBoard),
      metadata: {
        agentSlug: coordinatorSlug,
        triggerActorUserId: actorUserId,
      },
      status: 'failed',
    });
  } finally {
    eventBus.publishEphemeral({
      type: 'agent.status',
      conversationId,
      agentId: agentUserId,
      agentDisplayName: coordinatorName,
      phase: 'idle',
    });
  }
}
