import {
  createServiceAuthHeaders,
  INTERNAL_BUSINESS_SESSION_HEADER,
} from '@swhi/service-kit';
import {
  AI_WORKSPACE_APP_ID,
  AiMutationCommitResponseSchema,
  type AiAgentRunResponse,
  type AiClientAction,
  type AiMutationCommitResponse,
  type AiPlanExecutionRecord,
  type AiPlanExecutionStatus,
  type AiToolRichOutput,
  type MessageCard,
  type MessageCardAction,
} from '@swhi/system-contracts';
import type { MessageApiConfig } from '../config/env.js';

export function buildDisabledAgentCard(reason: string): MessageCard {
  return {
    kind: 'approval_request',
    title: '即时通讯 AI 能力待开启',
    subtitle: reason.slice(0, 240),
    statusLabel: '待管理员授权',
    statusTone: 'warning',
    actions: [
      {
        id: 'open-ai-policies',
        label: '前往 AI 中心配置授权',
        kind: 'open_app',
        appId: AI_WORKSPACE_APP_ID,
        route: '/admin/policies',
        primary: true,
      },
    ],
  };
}

export function buildAgentTurnPresentation(params: {
  response: AiAgentRunResponse;
  directAgentChat: boolean;
  actorUserId: string;
  finalReasoning?: string;
  thinkingSeconds?: number;
}): {
  card: MessageCard | null;
  extraMetadata: Record<string, unknown>;
} {
  const { response, directAgentChat, actorUserId, finalReasoning, thinkingSeconds } = params;
  const pendingPlans = response.outputs.filter(
    (
      out
    ): out is Extract<AiToolRichOutput, { renderer: 'mutation-plan' }> & { planToken: string } =>
      out.renderer === 'mutation-plan' && typeof out.planToken === 'string' && out.planToken.length > 0
  );

  const firstPlan = pendingPlans[0];
  const card: MessageCard | null = firstPlan
    ? {
        kind: 'approval_request',
        title: firstPlan.title.slice(0, 160),
        subtitle: firstPlan.summary.slice(0, 240),
        statusLabel: '待确认执行',
        statusTone: firstPlan.riskTone === 'danger' ? 'danger' : 'warning',
        fields: [
          { label: '目标应用', value: firstPlan.appId.slice(0, 200) },
          { label: '影响范围', value: `${firstPlan.totalAffected} 项` },
          ...firstPlan.changes.slice(0, 3).map((change) => ({
            label: change.action.slice(0, 40),
            value: (
              change.targetLabel
                ? `${change.sourceLabel} → ${change.targetLabel}`
                : change.sourceLabel
            ).slice(0, 200),
          })),
        ],
        actions: [
          {
            id: 'confirm-plan',
            label: (firstPlan.confirmLabel || '确认执行').slice(0, 40),
            kind: 'agent_callback',
            primary: true,
            callbackPayload: {
              planToken: firstPlan.planToken,
              appId: firstPlan.appId,
              toolId: firstPlan.toolId,
            },
          },
        ],
      }
    : null;

  const extraMetadata: Record<string, unknown> = {
    triggerActorUserId: actorUserId,
    ...(response.model ? { model: response.model } : {}),
    ...(finalReasoning ? { reasoningContent: finalReasoning } : {}),
    ...(thinkingSeconds !== undefined ? { thinkingSeconds } : {}),
    ...(response.usage?.totalTokens ? { totalTokens: response.usage.totalTokens } : {}),
    ...(response.steps.length > 0 ? { toolSteps: response.steps } : {}),
    ...(response.outputs.length > 0 ? { toolOutputs: response.outputs } : {}),
    ...(response.clientActions.length > 0 ? { clientActions: response.clientActions } : {}),
    ...(pendingPlans.length > 0 ? { committedPlanTokens: [] } : {}),
    ...(directAgentChat && response.clientActions.length > 0
      ? { autoExecuteClientActions: true }
      : {}),
  };

  return { card, extraMetadata };
}

export function messageContainsPlanToken(
  card: MessageCard | null | undefined,
  metadata: Record<string, unknown> | null | undefined,
  planToken: string
): boolean {
  const cardHasToken = Boolean(
    card?.actions?.some(
      (act) => act.kind === 'agent_callback' && act.callbackPayload?.planToken === planToken
    )
  );
  if (cardHasToken) return true;
  if (
    card?.collabBoard?.pendingPlanToken === planToken ||
    card?.collabBoard?.tasks.some((t) => t.planToken === planToken)
  ) {
    return true;
  }
  const outputs = Array.isArray(metadata?.toolOutputs) ? metadata.toolOutputs : [];
  return outputs.some(
    (item) =>
      typeof item === 'object' &&
      item !== null &&
      (item as { renderer?: unknown }).renderer === 'mutation-plan' &&
      (item as { planToken?: unknown }).planToken === planToken
  );
}

export function validateAgentCallbackTarget(params: {
  card: MessageCard | null | undefined;
  metadata: Record<string, unknown> | null | undefined;
  actorUserId: string;
  planToken: string;
}): { ok: false; statusCode: number; code: string; message: string } | null {
  const { card, metadata, actorUserId, planToken } = params;
  const meta = metadata ?? {};
  if (meta.audienceChangedAborted === true || card?.collabBoard?.status === 'circuit_broken') {
    return {
      ok: false,
      statusCode: 409,
      code: 'AUDIENCE_CHANGED_CIRCUIT_BROKEN',
      message: '群聊成员已发生变更，该协同方案已自动熔断并禁止执行',
    };
  }
  if (
    typeof meta.triggerActorUserId === 'string' &&
    meta.triggerActorUserId !== actorUserId
  ) {
    return {
      ok: false,
      statusCode: 403,
      code: 'FORBIDDEN',
      message: '仅发起该指令的成员可确认执行此变更方案',
    };
  }
  if (!messageContainsPlanToken(card, meta, planToken)) {
    return {
      ok: false,
      statusCode: 400,
      code: 'PLAN_TOKEN_MISMATCH',
      message: '该变更令牌不属于当前智能体消息',
    };
  }
  const planStates =
    meta.planStates && typeof meta.planStates === 'object'
      ? (meta.planStates as Record<string, AiPlanExecutionRecord>)
      : {};
  const priorState = planStates[planToken]?.status;
  if (priorState === 'executing') {
    return {
      ok: false,
      statusCode: 409,
      code: 'PLAN_COMMIT_IN_PROGRESS',
      message: '该变更方案正在执行中，请勿重复点击',
    };
  }
  if (
    (Array.isArray(meta.committedPlanTokens) &&
      meta.committedPlanTokens.includes(planToken)) ||
    priorState === 'succeeded' ||
    priorState === 'partially_succeeded'
  ) {
    return {
      ok: false,
      statusCode: 409,
      code: 'PLAN_ALREADY_COMMITTED',
      message: '该变更方案已确认执行，请勿重复提交',
    };
  }
  return null;
}

function clientActionToOpenAppCardAction(
  action: AiClientAction,
  idx: number
): MessageCardAction | null {
  if (action.type === 'app.open') {
    return {
      id: `open-app-${idx}`,
      label: (action.title || '打开目标应用').slice(0, 40),
      kind: 'open_app',
      appId: action.appId,
      ...(action.route ? { route: action.route } : {}),
    };
  }
  if (action.type === 'files.open_directory') {
    const route = action.folderId
      ? `/location/${encodeURIComponent(action.locationId)}?node=${encodeURIComponent(action.folderId)}`
      : `/location/${encodeURIComponent(action.locationId)}`;
    return {
      id: `open-dir-${idx}`,
      label: (action.title || '前往目标目录').slice(0, 40),
      kind: 'open_app',
      appId: 'files.workspace',
      route,
    };
  }
  return null;
}

export function mergeCommittedPlanIntoMessage(params: {
  currentCard: MessageCard | null | undefined;
  currentMetadata: Record<string, unknown> | null | undefined;
  planToken: string;
  commitResult: AiMutationCommitResponse;
}): {
  card: MessageCard | null;
  metadata: Record<string, unknown>;
} {
  const { currentCard, currentMetadata, planToken, commitResult } = params;
  const meta: Record<string, unknown> = { ...(currentMetadata ?? {}) };

  const prevCommitted = Array.isArray(meta.committedPlanTokens)
    ? meta.committedPlanTokens.filter((t): t is string => typeof t === 'string')
    : [];
  const committedSet = new Set([...prevCommitted, planToken]);
  meta.committedPlanTokens = Array.from(committedSet);

  const prevPlanStates =
    meta.planStates && typeof meta.planStates === 'object' && !Array.isArray(meta.planStates)
      ? { ...(meta.planStates as Record<string, AiPlanExecutionRecord>) }
      : {};
  const execStatus: AiPlanExecutionStatus =
    commitResult.executionStatus ?? 'succeeded';
  prevPlanStates[planToken] = {
    status: execStatus,
    summary: commitResult.summary.slice(0, 600),
    updatedAt: new Date().toISOString(),
  };
  meta.planStates = prevPlanStates;

  const prevOutputs = Array.isArray(meta.toolOutputs) ? [...meta.toolOutputs] : [];
  if (commitResult.output) {
    prevOutputs.push(commitResult.output);
  }
  meta.toolOutputs = prevOutputs;

  const prevActions = Array.isArray(meta.clientActions) ? [...meta.clientActions] : [];
  if (commitResult.clientActions.length > 0) {
    prevActions.push(...commitResult.clientActions);
    meta.clientActions = prevActions;
  }
  meta.lastCommitSummary = commitResult.summary;

  const hasRemainingPlans = prevOutputs.some(
    (item) =>
      typeof item === 'object' &&
      item !== null &&
      (item as { renderer?: unknown }).renderer === 'mutation-plan' &&
      typeof (item as { planToken?: unknown }).planToken === 'string' &&
      !committedSet.has((item as { planToken: string }).planToken)
  );

  if (!currentCard) {
    return { card: null, metadata: meta };
  }

  const remainingCardActions = (currentCard.actions ?? []).filter(
    (act) => !(act.kind === 'agent_callback' && act.callbackPayload?.planToken === planToken)
  );
  const appendedOpenActions = commitResult.clientActions
    .map((act, idx) => clientActionToOpenAppCardAction(act, idx))
    .filter((act): act is MessageCardAction => act !== null);
  const mergedActions = [...remainingCardActions, ...appendedOpenActions].slice(0, 4);

  const updatedCard: MessageCard = {
    ...currentCard,
    subtitle: commitResult.summary.slice(0, 240),
    statusLabel: hasRemainingPlans ? '部分已执行' : '已执行',
    statusTone: hasRemainingPlans ? 'warning' : 'success',
    actions: mergedActions.length > 0 ? mergedActions : undefined,
    updatedAt: new Date().toISOString(),
  };

  return { card: updatedCard, metadata: meta };
}

export function mergeFailedPlanIntoMessage(params: {
  currentCard: MessageCard | null | undefined;
  currentMetadata: Record<string, unknown> | null | undefined;
  planToken: string;
  status: 'failed' | 'unverified';
  summary: string;
}): {
  card: MessageCard | null;
  metadata: Record<string, unknown>;
} {
  const { currentCard, currentMetadata, planToken, status, summary } = params;
  const meta: Record<string, unknown> = { ...(currentMetadata ?? {}) };
  const prevPlanStates =
    meta.planStates && typeof meta.planStates === 'object' && !Array.isArray(meta.planStates)
      ? { ...(meta.planStates as Record<string, AiPlanExecutionRecord>) }
      : {};
  prevPlanStates[planToken] = {
    status,
    summary: summary.slice(0, 600),
    updatedAt: new Date().toISOString(),
  };
  meta.planStates = prevPlanStates;
  meta.lastCommitSummary = summary.slice(0, 600);

  if (!currentCard) {
    return { card: null, metadata: meta };
  }
  const updatedCard: MessageCard = {
    ...currentCard,
    subtitle: summary.slice(0, 240),
    statusLabel: status === 'unverified' ? '结果待核实' : '执行失败 · 可重试',
    statusTone: status === 'unverified' ? 'warning' : 'danger',
    updatedAt: new Date().toISOString(),
  };
  return { card: updatedCard, metadata: meta };
}

export async function commitPlanViaPlatformBroker(params: {
  config: MessageApiConfig;
  actorUserId: string;
  planToken: string;
  platformBusinessSessionId?: string;
  fetchImpl?: typeof fetch;
}): Promise<
  | { ok: true; data: AiMutationCommitResponse }
  | { ok: false; statusCode: number; code: string; message: string }
> {
  const {
    config,
    actorUserId,
    planToken,
    platformBusinessSessionId,
    fetchImpl = globalThis.fetch,
  } = params;
  const baseUrl = config.platformApiInternalUrl.replace(/\/+$/, '');

  let res: Response;
  try {
    res = await fetchImpl(`${baseUrl}/api/v1/internal/ai-tools/commit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...createServiceAuthHeaders(config.serviceId, config.serviceSecret),
        ...(platformBusinessSessionId
          ? { [INTERNAL_BUSINESS_SESSION_HEADER]: platformBusinessSessionId }
          : {}),
      },
      body: JSON.stringify({ actorUserId, planToken }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    return {
      ok: false,
      statusCode: 503,
      code: 'PLATFORM_BROKER_UNAVAILABLE',
      message: '平台 AI 工具执行网关暂不可达，请稍后重试',
    };
  }

  const rawText = await res.text();
  let parsedJson: unknown = null;
  try {
    parsedJson = rawText ? JSON.parse(rawText) : null;
  } catch {
    parsedJson = null;
  }

  if (!res.ok) {
    const errObj =
      typeof parsedJson === 'object' && parsedJson !== null
        ? ((parsedJson as { error?: { code?: string; message?: string } }).error ?? {})
        : {};
    return {
      ok: false,
      statusCode: res.status >= 400 && res.status < 600 ? res.status : 502,
      code: typeof errObj.code === 'string' ? errObj.code : 'COMMIT_FAILED',
      message: typeof errObj.message === 'string' ? errObj.message : '变更方案确认执行失败',
    };
  }

  const validated = AiMutationCommitResponseSchema.safeParse(parsedJson);
  if (!validated.success) {
    return {
      ok: false,
      statusCode: 502,
      code: 'INVALID_BROKER_RESPONSE',
      message: '平台网关返回的执行结果格式无效',
    };
  }
  if (!validated.data.ok) {
    const isUnverified = validated.data.executionStatus === 'unverified';
    return {
      ok: false,
      statusCode: isUnverified ? 504 : 422,
      code: isUnverified ? 'PLAN_EXECUTION_UNVERIFIED' : 'PLAN_EXECUTION_FAILED',
      message:
        validated.data.summary ||
        (isUnverified
          ? '调用业务服务执行超时，结果待核实；请先核实回执避免重复提交'
          : '变更方案执行未成功，请检查条件后重试'),
    };
  }

  return { ok: true, data: validated.data };
}
