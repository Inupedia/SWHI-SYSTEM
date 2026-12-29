import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AiAgentToolStep,
  AiClientAction,
  AiPlanExecutionRecord,
  AiToolRichOutput,
  FileRef,
} from '@swhi/system-contracts';
import { AiToolOutputCard, Button } from '@swhi/system-ui';
import { AlertCircle, Check, Eye, FolderOpen, ShieldAlert } from '@swhi/system-ui/icons';
import {
  buildFilesDirectoryRoute,
  commitAgentMessagePlan,
  consumeDirectAgentAutoActions,
  dispatchMessageClientAiTool,
  extractAgentTurnToolData,
} from './agent-actions-client';
import type { DisplayMessageItem } from './MessageTimeline';

export interface AgentTurnToolExecutionState {
  toolSteps: AiAgentToolStep[];
  effectiveOutputs: AiToolRichOutput[];
  effectiveClientActions: AiClientAction[];
  hasRichMutationPlanCard: boolean;
  committingPlanToken: string | null;
  committedPlanTokens: ReadonlySet<string>;
  planStates: Readonly<Record<string, AiPlanExecutionRecord>>;
  callbackError: string | null;
  handleConfirmPlan: (planToken: string) => Promise<boolean>;
  runClientAction: (action: AiClientAction) => void;
}

export function useAgentTurnToolExecution(params: {
  msg: DisplayMessageItem;
  isRecalled: boolean;
  onPreviewFile: (ref: FileRef) => void;
  onRevealFile?: (ref: FileRef) => void;
  onOpenApp?: (appId: string, route?: string) => void;
}): AgentTurnToolExecutionState {
  const { msg, isRecalled, onPreviewFile, onRevealFile, onOpenApp } = params;
  const [committingPlanToken, setCommittingPlanToken] = useState<string | null>(null);
  const [localCommittedTokens, setLocalCommittedTokens] = useState<Set<string>>(() => new Set());
  const [localOutputsByToken, setLocalOutputsByToken] = useState<Record<string, AiToolRichOutput>>(
    {}
  );
  const [localActionsByToken, setLocalActionsByToken] = useState<Record<string, AiClientAction[]>>(
    {}
  );
  const [localPlanStates, setLocalPlanStates] = useState<Record<string, AiPlanExecutionRecord>>({});
  const [callbackError, setCallbackError] = useState<string | null>(null);

  const meta = (msg.metadata ?? null) as Record<string, unknown> | null;
  const toolData = useMemo(() => extractAgentTurnToolData(meta), [meta]);

  const planStates = useMemo(
    () => ({ ...localPlanStates, ...toolData.planStates }),
    [localPlanStates, toolData.planStates]
  );

  const committedPlanTokens = useMemo(() => {
    const merged = new Set(toolData.committedPlanTokens);
    for (const tok of localCommittedTokens) merged.add(tok);
    return merged;
  }, [toolData.committedPlanTokens, localCommittedTokens]);

  const effectiveOutputs = useMemo(() => {
    const list = [...toolData.toolOutputs];
    for (const [token, output] of Object.entries(localOutputsByToken)) {
      if (!toolData.committedPlanTokens.has(token)) {
        list.push(output);
      }
    }
    return list;
  }, [toolData.toolOutputs, toolData.committedPlanTokens, localOutputsByToken]);

  const effectiveClientActions = useMemo(() => {
    const list = [...toolData.clientActions];
    for (const [token, actions] of Object.entries(localActionsByToken)) {
      if (!toolData.committedPlanTokens.has(token)) {
        list.push(...actions);
      }
    }
    return list;
  }, [toolData.clientActions, toolData.committedPlanTokens, localActionsByToken]);

  const hasRichMutationPlanCard = useMemo(
    () => effectiveOutputs.some((out) => out.renderer === 'mutation-plan'),
    [effectiveOutputs]
  );

  const runClientAction = useCallback(
    (action: AiClientAction) => {
      if (action.type === 'files.preview') {
        onPreviewFile(action.fileRef);
      } else if (action.type === 'files.reveal') {
        onRevealFile?.(action.fileRef);
      } else if (action.type === 'files.open_directory') {
        onOpenApp?.(
          'files.workspace',
          buildFilesDirectoryRoute(action.locationId, action.folderId)
        );
      } else if (action.type === 'app.open') {
        onOpenApp?.(action.appId, action.route);
      } else if (action.type === 'client.tool') {
        dispatchMessageClientAiTool(action, onOpenApp);
      }
    },
    [onOpenApp, onPreviewFile, onRevealFile]
  );

  useEffect(() => {
    if (isRecalled) return;
    const autoActions = consumeDirectAgentAutoActions({
      id: msg.id,
      createdAt: msg.createdAt,
      status: msg.status,
      metadata: meta,
      actions: toolData.clientActions,
    });
    for (const action of autoActions) {
      runClientAction(action);
    }
  }, [isRecalled, meta, msg.createdAt, msg.id, msg.status, runClientAction, toolData.clientActions]);

  const handleConfirmPlan = useCallback(
    async (planToken: string): Promise<boolean> => {
      if (!planToken || committingPlanToken || committedPlanTokens.has(planToken)) return false;
      setCallbackError(null);
      setCommittingPlanToken(planToken);
      try {
        const res = await commitAgentMessagePlan(msg.conversationId, msg.id, planToken);
        const execStatus = res.commit.executionStatus ?? (res.commit.ok ? 'succeeded' : 'failed');
        if (
          !res.commit.ok ||
          (execStatus !== 'succeeded' && execStatus !== 'partially_succeeded')
        ) {
          const errSummary = res.commit.summary || '变更方案确认执行失败';
          setLocalPlanStates((prev) => ({
            ...prev,
            [planToken]: { status: execStatus, summary: errSummary },
          }));
          setCallbackError(errSummary);
          return false;
        }
        setLocalPlanStates((prev) => ({
          ...prev,
          [planToken]: {
            status: execStatus,
            summary: res.commit.summary,
          },
        }));
        setLocalCommittedTokens((prev) => {
          const next = new Set(prev);
          next.add(planToken);
          return next;
        });
        if (res.commit.output) {
          setLocalOutputsByToken((prev) => ({ ...prev, [planToken]: res.commit.output! }));
        }
        if (res.commit.clientActions.length > 0) {
          setLocalActionsByToken((prev) => ({ ...prev, [planToken]: res.commit.clientActions }));
        }
        return true;
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : '变更方案确认执行失败';
        const errObj = err as { status?: number; code?: string };
        const fallbackStatus =
          (typeof errObj?.status === 'number' && errObj.status >= 500) ||
          errObj?.code === 'PLAN_EXECUTION_UNVERIFIED'
            ? 'unverified'
            : 'failed';
        setLocalPlanStates((prev) => ({
          ...prev,
          [planToken]: { status: fallbackStatus, summary: errMsg },
        }));
        setCallbackError(errMsg);
        return false;
      } finally {
        setCommittingPlanToken(null);
      }
    },
    [committedPlanTokens, committingPlanToken, msg.conversationId, msg.id]
  );

  return {
    toolSteps: toolData.toolSteps,
    effectiveOutputs,
    effectiveClientActions,
    hasRichMutationPlanCard,
    committingPlanToken,
    committedPlanTokens,
    planStates,
    callbackError,
    handleConfirmPlan,
    runClientAction,
  };
}

export const AgentTurnToolStepsBar: React.FC<{ steps: readonly AiAgentToolStep[] }> = ({
  steps,
}) => {
  if (steps.length === 0) return null;
  return (
    <div data-testid="agent-tool-steps" className="flex flex-wrap items-center gap-1.5">
      {steps.map((step) => (
        <span
          key={step.callId}
          className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/45 px-2.5 py-0.5 text-caption text-muted-foreground"
        >
          {step.status === 'error' ? (
            <AlertCircle className="size-3 text-destructive" aria-hidden="true" />
          ) : step.status === 'awaiting_confirmation' ? (
            <ShieldAlert className="size-3 text-primary" aria-hidden="true" />
          ) : (
            <Check className="size-3 text-primary" aria-hidden="true" />
          )}
          <span>
            {step.appName} · {step.title}
          </span>
        </span>
      ))}
    </div>
  );
};

export const AgentTurnToolOutputsSection: React.FC<{
  state: AgentTurnToolExecutionState;
  onPreviewFile: (ref: FileRef) => void;
  onRevealFile?: (ref: FileRef) => void;
  onOpenApp?: (appId: string, route?: string) => void;
}> = ({ state, onPreviewFile, onRevealFile, onOpenApp }) => {
  const {
    effectiveOutputs,
    effectiveClientActions,
    committingPlanToken,
    committedPlanTokens,
    planStates,
    callbackError,
    handleConfirmPlan,
    runClientAction,
  } = state;

  return (
    <>
      {effectiveOutputs.length > 0 ? (
        <div data-testid="agent-tool-outputs" className="flex w-full max-w-xl flex-col gap-2.5">
          {effectiveOutputs.map((output, idx) => (
            <AiToolOutputCard
              key={`${output.renderer}-${idx}`}
              output={output}
              onPreviewFile={onPreviewFile}
              onRevealFile={onRevealFile}
              onOpenDirectory={(locationId, folderId) =>
                onOpenApp?.('files.workspace', buildFilesDirectoryRoute(locationId, folderId))
              }
              onOpenApp={onOpenApp}
              onConfirmPlan={(token) => void handleConfirmPlan(token)}
              committingPlanToken={committingPlanToken}
              committedPlanTokens={committedPlanTokens}
              planStates={planStates}
            />
          ))}
        </div>
      ) : null}

      {effectiveClientActions.length > 0 ? (
        <div data-testid="agent-client-actions" className="flex flex-wrap items-center gap-1.5">
          {effectiveClientActions.map((act, idx) => (
            <Button
              key={`${act.type}-${idx}`}
              type="button"
              size="xs"
              variant="outline"
              onClick={(e) => {
                e.stopPropagation();
                runClientAction(act);
              }}
            >
              {act.type === 'files.preview' ? (
                <Eye className="mr-1 size-3.5" aria-hidden="true" />
              ) : (
                <FolderOpen className="mr-1 size-3.5" aria-hidden="true" />
              )}
              {act.title ||
                (act.type === 'files.preview'
                  ? '打开预览'
                  : act.type === 'files.reveal' || act.type === 'files.open_directory'
                    ? '前往目录'
                    : '打开页面')}
            </Button>
          ))}
        </div>
      ) : null}

      {callbackError ? (
        <p role="alert" className="text-caption text-destructive">
          {callbackError}
        </p>
      ) : null}
    </>
  );
};
