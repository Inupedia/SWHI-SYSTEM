import {
  AiAgentsListResponseSchema,
  AiAgentToolStepSchema,
  AiClientActionSchema,
  AiPlanExecutionRecordSchema,
  AiToolRichOutputSchema,
  type AiAgentSummary,
  type AiAgentToolStep,
  type AiClientAction,
  type AiMutationCommitResponse,
  type AiPlanExecutionRecord,
  type AiToolRichOutput,
  type MessageItem,
} from '@swhi/system-contracts';
import type { WorkspaceClient } from '@swhi/system-sdk';
import { BusinessSessionHttpError } from '@swhi/system-sdk/http';
import { httpClient, MessageApiError } from './api';

let activeWorkspaceSdk: WorkspaceClient | null = null;
const workspaceSdkListeners = new Set<(sdk: WorkspaceClient | null) => void>();

export function setActiveMessageWorkspaceSdk(sdk: WorkspaceClient | null): void {
  activeWorkspaceSdk = sdk;
  for (const listener of workspaceSdkListeners) {
    listener(sdk);
  }
}

export function getActiveMessageWorkspaceSdk(): WorkspaceClient | null {
  return activeWorkspaceSdk;
}

export function subscribeMessageWorkspaceSdk(
  listener: (sdk: WorkspaceClient | null) => void
): () => void {
  workspaceSdkListeners.add(listener);
  return () => {
    workspaceSdkListeners.delete(listener);
  };
}

export function dispatchMessageClientAiTool(
  action: Extract<AiClientAction, { type: 'client.tool' }>,
  fallbackOpenApp?: (appId: string, route?: string) => void
): void {
  if (activeWorkspaceSdk) {
    void activeWorkspaceSdk.navigation
      .openApp({
        appId: action.appId,
        clientTool: { toolId: action.toolId, args: action.args },
      })
      .catch(() => {
        fallbackOpenApp?.(action.appId);
      });
    return;
  }
  fallbackOpenApp?.(action.appId);
}

export interface CommitAgentMessagePlanResult {
  item: MessageItem;
  commit: AiMutationCommitResponse;
}

export async function fetchMessageAgents(): Promise<AiAgentSummary[]> {
  try {
    const raw = await httpClient.requestJson<unknown>('/api/v1/agents');
    return AiAgentsListResponseSchema.parse(raw).items;
  } catch (err) {
    if (err instanceof BusinessSessionHttpError) {
      throw new MessageApiError(err.status, err.code, err.message);
    }
    throw err;
  }
}

export async function commitAgentMessagePlan(
  conversationId: string,
  messageId: string,
  planToken: string
): Promise<CommitAgentMessagePlanResult> {
  try {
    return await httpClient.requestJson<CommitAgentMessagePlanResult>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/agent-callback`,
      {
        method: 'POST',
        body: { planToken },
      }
    );
  } catch (err) {
    if (err instanceof BusinessSessionHttpError) {
      throw new MessageApiError(err.status, err.code, err.message);
    }
    throw err;
  }
}

export async function resumeAgentTeamMessage(
  conversationId: string,
  messageId: string,
  input: { humanAnswer?: string; committedPlanToken?: string }
): Promise<{ item: MessageItem }> {
  try {
    return await httpClient.requestJson<{ item: MessageItem }>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/team-resume`,
      {
        method: 'POST',
        body: input,
      }
    );
  } catch (err) {
    if (err instanceof BusinessSessionHttpError) {
      throw new MessageApiError(err.status, err.code, err.message);
    }
    throw err;
  }
}

export function buildFilesDirectoryRoute(locationId: string, folderId?: string | null): string {
  return folderId
    ? `/location/${encodeURIComponent(locationId)}?node=${encodeURIComponent(folderId)}`
    : `/location/${encodeURIComponent(locationId)}`;
}

export interface ParsedAgentTurnToolData {
  toolSteps: AiAgentToolStep[];
  toolOutputs: AiToolRichOutput[];
  clientActions: AiClientAction[];
  committedPlanTokens: Set<string>;
  planStates: Record<string, AiPlanExecutionRecord>;
}

export function extractAgentTurnToolData(
  metadata: Record<string, unknown> | null | undefined
): ParsedAgentTurnToolData {
  if (!metadata) {
    return {
      toolSteps: [],
      toolOutputs: [],
      clientActions: [],
      committedPlanTokens: new Set(),
      planStates: {},
    };
  }

  const toolSteps: AiAgentToolStep[] = [];
  if (Array.isArray(metadata.toolSteps)) {
    for (const raw of metadata.toolSteps) {
      const parsed = AiAgentToolStepSchema.safeParse(raw);
      if (parsed.success) toolSteps.push(parsed.data);
    }
  }

  const toolOutputs: AiToolRichOutput[] = [];
  if (Array.isArray(metadata.toolOutputs)) {
    for (const raw of metadata.toolOutputs) {
      const parsed = AiToolRichOutputSchema.safeParse(raw);
      if (parsed.success) toolOutputs.push(parsed.data);
    }
  }

  const clientActions: AiClientAction[] = [];
  if (Array.isArray(metadata.clientActions)) {
    for (const raw of metadata.clientActions) {
      const parsed = AiClientActionSchema.safeParse(raw);
      if (parsed.success) clientActions.push(parsed.data);
    }
  }

  const committedPlanTokens = new Set<string>(
    Array.isArray(metadata.committedPlanTokens)
      ? metadata.committedPlanTokens.filter((v): v is string => typeof v === 'string')
      : []
  );

  const planStates: Record<string, AiPlanExecutionRecord> = {};
  if (metadata.planStates && typeof metadata.planStates === 'object' && !Array.isArray(metadata.planStates)) {
    for (const [k, raw] of Object.entries(metadata.planStates as Record<string, unknown>)) {
      const parsed = AiPlanExecutionRecordSchema.safeParse(raw);
      if (parsed.success) planStates[k] = parsed.data;
    }
  }

  return { toolSteps, toolOutputs, clientActions, committedPlanTokens, planStates };
}

const autoExecutedMessageIds = new Set<string>();

/**
 * In 1v1 direct agent conversations (`metadata.autoExecuteClientActions === true`),
 * automatically triggers fresh live UI actions (e.g. Quick Look file preview or app navigation)
 * exactly once within 20 seconds of message creation — never re-firing on historical reload.
 */
export function consumeDirectAgentAutoActions(params: {
  id: string;
  createdAt: string;
  status?: string;
  metadata?: Record<string, unknown> | null;
  actions: readonly AiClientAction[];
}): AiClientAction[] {
  const { id, createdAt, status, metadata, actions } = params;
  if (!metadata || metadata.autoExecuteClientActions !== true) return [];
  if (status === 'streaming' || id.startsWith('pending:') || actions.length === 0) return [];
  if (autoExecutedMessageIds.has(id)) return [];

  const createdMs = Date.parse(createdAt);
  if (!Number.isFinite(createdMs) || Math.abs(Date.now() - createdMs) > 20_000) {
    autoExecutedMessageIds.add(id);
    return [];
  }

  autoExecutedMessageIds.add(id);
  return [...actions];
}

export function resetAutoExecutedAgentMessagesForTest(): void {
  autoExecutedMessageIds.clear();
}
