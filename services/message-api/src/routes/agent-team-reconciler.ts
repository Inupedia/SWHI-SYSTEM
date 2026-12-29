import {
  AiInternalClientError,
  type AiInternalClient,
} from '@swhi/service-kit';
import type {
  AiCollabTaskBoardPayload,
  AiMutationCommitResponse,
  AiPlanExecutionStatus,
  AiTeamRunResponse,
  MessageItem,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import type { MessageApiConfig } from '../config/env.js';
import type { MessageEventBus } from '../events/bus.js';
import { buildMessageAiClient, deriveAgentUserId } from './agent-catalog-resolver.js';
import { hasSharedConversationAudienceChanged } from './agent-context-builder.js';
import { updateExistingAgentCardMessage } from './agent-runtime.js';
import {
  buildCollabMessageBody,
  buildCollabTaskBoardMessageCard,
} from './agent-team-runtime.js';
import { mapMessageRow, type MessageRow } from './message-helpers.js';

function boardProgressSignature(res: AiTeamRunResponse): string {
  const tasksSig = res.board.tasks
    .map((t) => `${t.taskKey}:${t.status}:${t.summary ?? ''}`)
    .join('|');
  return `${res.status}#${res.board.pendingPlanToken ?? ''}#${res.board.pendingQuestion?.taskKey ?? ''}#${tasksSig}`;
}

export function sanitizeCircuitBrokenBoard(
  board: AiCollabTaskBoardPayload,
  errorMessage: string
): AiCollabTaskBoardPayload {
  return {
    ...board,
    status: 'circuit_broken',
    pendingPlanToken: null,
    pendingQuestion: null,
    synthesisMarkdown: null,
    errorMessage,
    tasks: board.tasks.map((t) => ({
      ...t,
      status:
        t.status === 'running' ||
        t.status === 'pending' ||
        t.status === 'awaiting_confirmation' ||
        t.status === 'awaiting_human'
          ? 'skipped'
          : t.status,
      summary: null,
      planToken: null,
      questionPrompt: null,
      humanAnswer: null,
    })),
  };
}

export async function applyTeamResponseToMessageCard(params: {
  pool: Pool;
  eventBus: MessageEventBus;
  conversationId: string;
  projectId: string | null;
  messageId: string;
  actorId: string;
  existingMeta: Record<string, unknown>;
  teamRes: AiTeamRunResponse;
}): Promise<{ settled: boolean; item: MessageItem | null }> {
  const {
    pool,
    eventBus,
    conversationId,
    projectId,
    messageId,
    actorId,
    existingMeta,
    teamRes,
  } = params;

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
      const brokenBoard = sanitizeCircuitBrokenBoard(
        teamRes.board,
        '群成员在协同执行期间发生变更，已自动熔断保护历史可见边界'
      );
      const sanitizedMeta: Record<string, unknown> = {
        ...existingMeta,
        teamRunId: teamRes.teamRunId,
        audienceChangedAborted: true,
        toolOutputs: [],
        toolSteps: [],
      };
      const item = await updateExistingAgentCardMessage({
        pool,
        eventBus,
        conversationId,
        projectId,
        messageId,
        actorId,
        body: '群聊成员在多智能体协同期间发生变更，已自动熔断并阻断结果投递，请重新发起协同任务。',
        card: buildCollabTaskBoardMessageCard(brokenBoard),
        metadata: sanitizedMeta,
        status: 'complete',
      });
      return { settled: true, item };
    }
  }

  const prevOutputs = Array.isArray(existingMeta.toolOutputs) ? existingMeta.toolOutputs : [];
  const mergedOutputs =
    teamRes.outputs.length > 0
      ? [
          ...prevOutputs.filter(
            (prev) =>
              !teamRes.outputs.some(
                (next) =>
                  next.renderer === 'mutation-plan' &&
                  (prev as { planToken?: unknown })?.planToken === next.planToken
              )
          ),
          ...teamRes.outputs,
        ].slice(-12)
      : prevOutputs;

  const msgStatus =
    teamRes.status === 'running'
      ? ('streaming' as const)
      : teamRes.status === 'failed'
        ? ('failed' as const)
        : ('complete' as const);

  const item = await updateExistingAgentCardMessage({
    pool,
    eventBus,
    conversationId,
    projectId,
    messageId,
    actorId,
    body: buildCollabMessageBody(teamRes),
    card: buildCollabTaskBoardMessageCard(teamRes.board),
    metadata: {
      ...existingMeta,
      teamRunId: teamRes.teamRunId,
      model: teamRes.model,
      totalTokens: teamRes.usage.totalTokens,
      ...(teamRes.steps.length > 0 ? { toolSteps: teamRes.steps } : {}),
      ...(mergedOutputs.length > 0 ? { toolOutputs: mergedOutputs } : {}),
    },
    status: msgStatus,
  });

  return { settled: teamRes.status !== 'running', item };
}

export class TeamCardReconciler {
  private readonly watchers = new Map<string, Promise<void>>();
  private stopped = false;

  constructor(
    private readonly deps: {
      pool: Pool;
      config: MessageApiConfig;
      eventBus: MessageEventBus;
      aiClient?: AiInternalClient;
      pollIntervalMs?: number;
      onWarn?: (err: unknown) => void;
    }
  ) {}

  watchTeamRun(params: {
    teamRunId: string;
    conversationId: string;
    projectId: string | null;
    messageId: string;
    actorId: string;
    initialSignature?: string;
  }): void {
    if (this.stopped || this.watchers.has(params.messageId)) return;
    const aiClient = buildMessageAiClient(this.deps.config, this.deps.aiClient);
    if (!aiClient || typeof aiClient.getAgentTeamRun !== 'function') return;

    const job = this.pollLoop(aiClient, params)
      .catch((err) => {
        this.deps.onWarn?.(err);
      })
      .finally(() => {
        this.watchers.delete(params.messageId);
      });
    this.watchers.set(params.messageId, job);
  }

  async recoverInFlightTeamCards(): Promise<number> {
    if (this.stopped) return 0;
    const res = await this.deps.pool
      .query<MessageRow & { conv_project_id: string | null }>(
        `SELECT m.*, c.project_id AS conv_project_id
         FROM msg_messages m
         JOIN msg_conversations c ON c.id = m.conversation_id
         WHERE m.status = 'streaming'
           AND m.sender_kind = 'agent'
           AND m.recalled_at IS NULL
         ORDER BY m.created_at DESC
         LIMIT 16`
      )
      .catch(() => ({ rows: [] as Array<MessageRow & { conv_project_id: string | null }> }));

    let count = 0;
    for (const row of res.rows) {
      const msg = mapMessageRow(row);
      const meta = (msg.metadata ?? {}) as Record<string, unknown>;
      const teamRunId =
        msg.card?.collabBoard?.teamRunId ??
        (typeof meta.teamRunId === 'string' ? meta.teamRunId : '');
      if (!teamRunId || msg.card?.kind !== 'collab_task_board') continue;
      count += 1;
      this.watchTeamRun({
        teamRunId,
        conversationId: msg.conversationId,
        projectId: row.conv_project_id ?? null,
        messageId: msg.id,
        actorId: msg.senderUserId,
      });
    }
    return count;
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.watchers.size > 0) {
      await Promise.allSettled([...this.watchers.values()]);
    }
  }

  private async pollLoop(
    aiClient: AiInternalClient,
    params: {
      teamRunId: string;
      conversationId: string;
      projectId: string | null;
      messageId: string;
      actorId: string;
      initialSignature?: string;
    }
  ): Promise<void> {
    const intervalMs = Math.max(80, this.deps.pollIntervalMs ?? 650);
    const maxDeadlineMs = Date.now() + 12 * 60_000;
    let lastSig = params.initialSignature ?? '';

    while (!this.stopped && Date.now() < maxDeadlineMs) {
      await new Promise((r) => setTimeout(r, intervalMs));
      if (this.stopped) return;

      try {
        const latest = await aiClient.getAgentTeamRun!(params.teamRunId);
        const nextSig = boardProgressSignature(latest);
        if (nextSig === lastSig && latest.status === 'running') {
          continue;
        }
        lastSig = nextSig;

        const msgRes = await this.deps.pool.query<MessageRow>(
          `SELECT * FROM msg_messages WHERE id = $1 AND conversation_id = $2`,
          [params.messageId, params.conversationId]
        );
        const row = msgRes.rows[0];
        if (!row || row.recalled_at) return;
        const freshMsg = mapMessageRow(row);
        const existingMeta = (freshMsg.metadata ?? {}) as Record<string, unknown>;

        const applied = await applyTeamResponseToMessageCard({
          pool: this.deps.pool,
          eventBus: this.deps.eventBus,
          conversationId: params.conversationId,
          projectId: params.projectId,
          messageId: params.messageId,
          actorId: params.actorId,
          existingMeta,
          teamRes: latest,
        });
        if (applied.settled) return;
      } catch (err) {
        if (err instanceof AiInternalClientError && err.statusCode === 404) {
          return;
        }
        this.deps.onWarn?.(err);
      }
    }
  }
}

export async function resumeTeamCardAfterPlanCallback(params: {
  pool: Pool;
  config: MessageApiConfig;
  eventBus: MessageEventBus;
  aiClient?: AiInternalClient;
  reconciler?: TeamCardReconciler;
  conversationId: string;
  messageId: string;
  actorUserId: string;
  platformBusinessSessionId?: string;
  planToken: string;
  callbackOutcome:
    | { ok: true; item: MessageItem; commit: AiMutationCommitResponse }
    | { ok: false; statusCode: number; code: string; message: string };
}): Promise<
  | { ok: true; item: MessageItem; commit: AiMutationCommitResponse }
  | { ok: false; statusCode: number; code: string; message: string }
> {
  const {
    pool,
    config,
    eventBus,
    conversationId,
    messageId,
    actorUserId,
    platformBusinessSessionId,
    planToken,
    callbackOutcome,
  } = params;

  const msgRes = await pool.query<MessageRow>(
    `SELECT * FROM msg_messages WHERE id = $1 AND conversation_id = $2`,
    [messageId, conversationId]
  );
  const row = msgRes.rows[0];
  if (!row || row.recalled_at) return callbackOutcome;
  const existingMsg = mapMessageRow(row);
  const board = existingMsg.card?.collabBoard;
  const meta = (existingMsg.metadata ?? {}) as Record<string, unknown>;
  const teamRunId =
    board?.teamRunId ?? (typeof meta.teamRunId === 'string' ? meta.teamRunId : '');
  if (existingMsg.card?.kind !== 'collab_task_board' || !board || !teamRunId) {
    return callbackOutcome;
  }

  const aiClient = buildMessageAiClient(config, params.aiClient);
  if (!aiClient || typeof aiClient.resumeAgentTeam !== 'function') {
    return callbackOutcome;
  }

  let outcomeStatus: AiPlanExecutionStatus;
  let outcomeSummary: string;
  if (!callbackOutcome.ok) {
    if (
      callbackOutcome.statusCode === 403 ||
      callbackOutcome.statusCode === 409 ||
      callbackOutcome.statusCode === 400
    ) {
      return callbackOutcome;
    }
    outcomeStatus = callbackOutcome.statusCode >= 500 ? 'unverified' : 'failed';
    outcomeSummary = callbackOutcome.message;
  } else {
    outcomeStatus =
      callbackOutcome.commit.executionStatus ??
      (callbackOutcome.commit.ok ? 'succeeded' : 'failed');
    outcomeSummary = callbackOutcome.commit.summary;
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

  const useAsync = Boolean(params.reconciler && typeof aiClient.getAgentTeamRun === 'function');
  try {
    const resumed = await aiClient.resumeAgentTeam(
      teamRunId,
      {
        actorUserId,
        planToken,
        committedPlanToken: planToken,
        planExecutionOutcome: {
          status: outcomeStatus,
          summary: outcomeSummary,
        },
        audienceScope: {
          mode: 'shared',
          conversationKind: conv?.kind ?? 'group',
          projectId,
          memberUserIds: snap?.snapshotMemberIds ?? [],
        },
        ...(useAsync ? { asyncMode: true } : {}),
      },
      platformBusinessSessionId
        ? { actorProof: { platformBusinessSessionId } }
        : undefined
    );

    const agentSlug =
      typeof meta.agentSlug === 'string' ? meta.agentSlug : board.coordinatorAgentSlug;
    const applied = await applyTeamResponseToMessageCard({
      pool,
      eventBus,
      conversationId,
      projectId,
      messageId,
      actorId: deriveAgentUserId(agentSlug),
      existingMeta: meta,
      teamRes: resumed,
    });

    if (!applied.settled && useAsync && params.reconciler) {
      params.reconciler.watchTeamRun({
        teamRunId: resumed.teamRunId,
        conversationId,
        projectId,
        messageId,
        actorId: deriveAgentUserId(agentSlug),
        initialSignature: boardProgressSignature(resumed),
      });
    }

    if (!callbackOutcome.ok) {
      return callbackOutcome;
    }
    return {
      ok: true,
      item: applied.item ?? callbackOutcome.item,
      commit: callbackOutcome.commit,
    };
  } catch {
    return callbackOutcome;
  }
}
