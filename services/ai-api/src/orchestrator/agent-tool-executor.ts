import type {
  AiActiveWorkspaceContext,
  AiAgentStreamEvent,
  AiAgentToolStep,
  AiAudienceScope,
  AiChatMessage,
  AiClientAction,
  AiEvidenceReceipt,
  AiToolCall,
  AiToolExecutionResult,
  AiToolRichOutput,
  AiUsageCounters,
  AppAiToolDescriptor,
  SpotlightActionDescriptor,
  SpotlightAiResolvedAction,
} from '@swhi/system-contracts';
import {
  estimateModelRequestInputTokens,
  type ResolvedRuntimeBudget,
} from './agent-budget.js';
import {
  resolveSpotlightNavToolCall,
  safeParseJsonObject,
  SPOTLIGHT_NAV_TOOL_NAME,
  summarizeRichOutputForModel,
} from './agent-prompt.js';
import type { AiToolBrokerAdapter } from './tool-broker-client.js';

export interface ExecuteAgentToolBatchParams {
  pendingToolCalls: readonly AiToolCall[];
  messages: readonly AiChatMessage[];
  steps: readonly AiAgentToolStep[];
  outputs: readonly AiToolRichOutput[];
  clientActions: readonly AiClientAction[];
  evidenceReceipts: readonly AiEvidenceReceipt[];
  evidenceBytesUsed: number;
  mutationPlanCount: number;
  legacyAction: SpotlightAiResolvedAction | null;
  awaitingConfirmation: boolean;
  toolLookup: ReadonlyMap<string, AppAiToolDescriptor>;
  availableActions: readonly SpotlightActionDescriptor[];
  actorUserId: string;
  activeContext: AiActiveWorkspaceContext | null;
  audienceScope: AiAudienceScope | null;
  usage: AiUsageCounters;
  budget: ResolvedRuntimeBudget;
  deadlineAtMs: number;
  toolBroker: AiToolBrokerAdapter;
  actorProof?: import('@swhi/service-kit').AiActorProofHeaders;
  signal?: AbortSignal;
  onEvent?: (event: AiAgentStreamEvent) => void;
}

export interface ExecuteAgentToolBatchResult {
  messages: AiChatMessage[];
  steps: AiAgentToolStep[];
  outputs: AiToolRichOutput[];
  clientActions: AiClientAction[];
  evidenceReceipts: AiEvidenceReceipt[];
  evidenceBytesUsed: number;
  mutationPlanCount: number;
  legacyAction: SpotlightAiResolvedAction | null;
  awaitingConfirmation: boolean;
  toolBudgetExhausted: boolean;
  budgetTruncated: boolean;
  budgetNotice: string;
}

function computeMaxDeliverableChars(params: {
  budget: ResolvedRuntimeBudget;
  evidenceBytesUsed: number;
  currentMessages: readonly AiChatMessage[];
  usage: AiUsageCounters;
}): number {
    const remainingBytes = Math.max(0, params.budget.maxEvidenceBytes - params.evidenceBytesUsed);
  let charAllowance = Math.max(512, Math.floor(remainingBytes / 2));

  if (params.budget.maxTotalTokens > 0) {
    const currentPromptTokens = estimateModelRequestInputTokens(params.currentMessages);
    const remainingTotalTokens = params.budget.maxTotalTokens - params.usage.totalTokens;
    const availableForNewToolPayload = Math.max(
      0,
      remainingTotalTokens - currentPromptTokens - 256
    );
    const tokenCharCap = Math.max(320, Math.floor(availableForNewToolPayload / 0.65));
    charAllowance = Math.min(charAllowance, tokenCharCap);
  }

  if (params.budget.maxInputTokens > 0) {
    const currentPromptTokens = estimateModelRequestInputTokens(params.currentMessages);
    const availableInput = Math.max(0, params.budget.maxInputTokens - currentPromptTokens - 160);
    charAllowance = Math.min(charAllowance, Math.max(320, Math.floor(availableInput / 0.65)));
  }

  return charAllowance;
}

export function reconcileToolEvidenceAndOutput(params: {
  toolId: string;
  outcome: AiToolExecutionResult;
  maxDeliverableChars: number;
}): {
  uiOutput: AiToolRichOutput | undefined;
  receipts: AiEvidenceReceipt[];
  deliveredEvidenceForModel: Array<Record<string, unknown>>;
  reconciledData: Record<string, unknown> | undefined;
  reconciledSummary: string;
  consumedBytes: number;
} {
  const { toolId, outcome, maxDeliverableChars } = params;
  let uiOutput = outcome.output;
  let reconciledData = outcome.data ? { ...outcome.data } : undefined;
  let reconciledSummary = outcome.summary;
  const receipts: AiEvidenceReceipt[] = [];
  const deliveredEvidenceForModel: Array<Record<string, unknown>> = [];
  let consumedBytes = 0;
  let remainingChars = maxDeliverableChars;

  if (Array.isArray(outcome.evidence) && outcome.evidence.length > 0) {
    let anyClippedByRuntime = false;
    let firstNextOffset: number | null = null;
    let totalSourceChars = 0;
    let totalDeliveredChars = 0;

    for (const ev of outcome.evidence) {
      const extractedLen = ev.content.length;
      const allowLen = Math.max(0, Math.min(extractedLen, remainingChars));
      const deliveredText = ev.content.slice(0, allowLen);
      const deliveredLen = deliveredText.length;
      remainingChars = Math.max(0, remainingChars - deliveredLen);
      consumedBytes += Buffer.byteLength(deliveredText, 'utf8');

      const clippedHere = deliveredLen < extractedLen;
      if (clippedHere) anyClippedByRuntime = true;
      const complete = Boolean(ev.coverage.complete) && !clippedHere;
      const charOffset = ev.coverage.charOffset ?? 0;
      const nextCharOffset = !complete
        ? clippedHere
          ? charOffset + deliveredLen
          : (ev.coverage.nextCharOffset ?? charOffset + deliveredLen)
        : null;
      if (firstNextOffset === null && nextCharOffset !== null) {
        firstNextOffset = nextCharOffset;
      }
      totalSourceChars += ev.coverage.total;
      totalDeliveredChars += deliveredLen;

      const receipt: AiEvidenceReceipt = {
        evidenceId: ev.evidenceId,
        sourceType: ev.sourceType ?? 'file_document',
        sourceId: ev.sourceId,
        title: ev.title,
        ...(ev.versionId !== undefined ? { versionId: ev.versionId } : {}),
        ...(ev.versionLabel ? { versionLabel: ev.versionLabel } : {}),
        ...(ev.sectionLabel ? { sectionLabel: ev.sectionLabel } : {}),
        ...(ev.sheetName ? { sheetName: ev.sheetName } : {}),
        ...(ev.cellRange ? { cellRange: ev.cellRange } : {}),
        coverage: {
          unit: ev.coverage.unit ?? 'chars',
          total: ev.coverage.total,
          extracted: extractedLen,
          deliveredToModel: deliveredLen,
          complete,
          ...(ev.coverage.totalSections !== undefined
            ? { totalSections: ev.coverage.totalSections }
            : {}),
          ...(ev.coverage.deliveredSections !== undefined
            ? { deliveredSections: ev.coverage.deliveredSections }
            : {}),
          charOffset,
          nextCharOffset,
          ...(ev.coverage.truncationReason
            ? { truncationReason: ev.coverage.truncationReason }
            : {}),
        },
      };
      receipts.push(receipt);
      deliveredEvidenceForModel.push({
        evidenceId: ev.evidenceId,
        sourceId: ev.sourceId,
        title: ev.title,
        ...(ev.versionId ? { versionId: ev.versionId } : {}),
        ...(ev.versionLabel ? { versionLabel: ev.versionLabel } : {}),
        ...(ev.sectionLabel ? { sectionLabel: ev.sectionLabel } : {}),
        ...(ev.sheetName ? { sheetName: ev.sheetName } : {}),
        ...(ev.cellRange ? { cellRange: ev.cellRange } : {}),
        coverage: receipt.coverage,
        content: deliveredText,
      });
    }

    if (anyClippedByRuntime) {
      reconciledData = {
        ...(reconciledData ?? {}),
        truncated: true,
        deliveredToModelChars: totalDeliveredChars,
        ...(firstNextOffset !== null ? { nextCharOffset: firstNextOffset } : {}),
      };
      reconciledSummary = `${reconciledSummary.replace(/全量完整读取/g, '受预算限制分段送达')}（模型实际接收 ${totalDeliveredChars}/${totalSourceChars} 字）`;
      if (uiOutput?.renderer === 'markdown') {
        const noticeBanner = `> **模型证据覆盖声明**：受单任务证据预算限制，本次提取内容中实际送入模型 **${totalDeliveredChars} / ${totalSourceChars}** 字（未完整覆盖全文${firstNextOffset !== null ? `，可按 \`charOffset=${firstNextOffset}\` 续读` : ''}）。\n\n`;
        uiOutput = {
          ...uiOutput,
          markdown: `${noticeBanner}${uiOutput.markdown.replace(/全量完整读取/g, `部分送达模型（${totalDeliveredChars}/${totalSourceChars} 字）`)}`,
        };
      }
    }

    return {
      uiOutput,
      receipts,
      deliveredEvidenceForModel,
      reconciledData,
      reconciledSummary,
      consumedBytes,
    };
  }

  // Fallback reconciliation when a tool returns `renderer: 'markdown'` without structured `evidence`
  if (uiOutput?.renderer === 'markdown') {
    const rawMd = uiOutput.markdown;
    const totalLen = rawMd.length;
    const deliveredLen = Math.min(totalLen, remainingChars);
    consumedBytes += Buffer.byteLength(rawMd.slice(0, deliveredLen), 'utf8');
    const clipped = deliveredLen < totalLen;
    receipts.push({
      evidenceId: `md:${toolId}:${totalLen}`,
      sourceType: 'file_document',
      sourceId: uiOutput.title || toolId,
      title: (uiOutput.title || toolId).slice(0, 200),
      coverage: {
        unit: 'chars',
        total: totalLen,
        extracted: totalLen,
        deliveredToModel: deliveredLen,
        complete: !clipped,
        charOffset: 0,
        nextCharOffset: clipped ? deliveredLen : null,
      },
    });
    if (clipped) {
      reconciledData = {
        ...(reconciledData ?? {}),
        truncated: true,
        deliveredToModelChars: deliveredLen,
      };
      reconciledSummary = `${reconciledSummary.replace(/全量完整读取/g, '部分送达模型')}（模型实际接收 ${deliveredLen}/${totalLen} 字）`;
      uiOutput = {
        ...uiOutput,
        markdown: `> **模型证据覆盖声明**：本次实际送入模型 **${deliveredLen} / ${totalLen}** 字（未覆盖尾部内容）。\n\n${rawMd.replace(/全量完整读取/g, `部分送达模型（${deliveredLen}/${totalLen} 字）`)}`,
      };
    }
  }

  return {
    uiOutput,
    receipts,
    deliveredEvidenceForModel,
    reconciledData,
    reconciledSummary,
    consumedBytes,
  };
}

export async function executeAgentToolBatch(
  params: ExecuteAgentToolBatchParams
): Promise<ExecuteAgentToolBatchResult> {
  const nextMessages = [...params.messages];
  const nextSteps = [...params.steps];
  const nextOutputs = [...params.outputs];
  const nextClientActions = [...params.clientActions];
  const nextEvidenceReceipts = [...params.evidenceReceipts];
  let evidenceBytesUsed = params.evidenceBytesUsed;
  let mutationPlanCount = params.mutationPlanCount;
  let nextLegacyAction = params.legacyAction;
  let nextAwaitingConfirmation = params.awaitingConfirmation;
  let toolBudgetExhausted = false;
  let budgetTruncated = false;
  let budgetNotice = '';

  for (const tc of params.pendingToolCalls) {
    if (Date.now() >= params.deadlineAtMs) {
      toolBudgetExhausted = true;
      budgetTruncated = true;
      budgetNotice = `已达单任务执行时限预算（${Math.round(params.budget.deadlineMs / 1000)}s），剩余工具调用已停止并输出已完成结论。`;
      nextMessages.push({
        role: 'tool',
        toolCallId: tc.id,
        name: tc.name,
        content: JSON.stringify({ ok: false, budgetSkipped: true, summary: budgetNotice }),
      });
      continue;
    }

    const parsedArgs = safeParseJsonObject(tc.argumentsJson);

    if (tc.name === SPOTLIGHT_NAV_TOOL_NAME) {
      const nav = resolveSpotlightNavToolCall(params.availableActions, parsedArgs);
      if (nav.legacyAction) nextLegacyAction = nav.legacyAction;
      nextMessages.push({
        role: 'tool',
        toolCallId: tc.id,
        name: tc.name,
        content: nav.toolPayload,
      });
      continue;
    }

    if (nextSteps.length >= params.budget.maxToolCalls || nextSteps.length >= 16) {
      toolBudgetExhausted = true;
      budgetTruncated = true;
      budgetNotice = `已达单任务工具执行次数预算上限（${nextSteps.length}/${params.budget.maxToolCalls}），后续工具调用已收敛并保留当前结果。`;
      nextMessages.push({
        role: 'tool',
        toolCallId: tc.id,
        name: tc.name,
        content: JSON.stringify({ ok: false, budgetSkipped: true, summary: budgetNotice }),
      });
      continue;
    }

    const descriptor = params.toolLookup.get(tc.name);
    if (!descriptor) {
      nextMessages.push({
        role: 'tool',
        toolCallId: tc.id,
        name: tc.name,
        content: JSON.stringify({ ok: false, summary: `未知或未授权的工具 ${tc.name}` }),
      });
      continue;
    }

    if (
      descriptor.tool.kind === 'mutation' &&
      mutationPlanCount >= params.budget.maxMutationPlans
    ) {
      nextMessages.push({
        role: 'tool',
        toolCallId: tc.id,
        name: tc.name,
        content: JSON.stringify({
          ok: false,
          budgetSkipped: true,
          summary: `单次任务最多生成 ${params.budget.maxMutationPlans} 份待确认变更方案，请先确认已生成方案`,
        }),
      });
      continue;
    }

    const runningStep: AiAgentToolStep = {
      callId: tc.id,
      toolId: descriptor.tool.id,
      title: descriptor.tool.title,
      appId: descriptor.appId,
      appName: descriptor.appName,
      kind: descriptor.tool.kind,
      status: 'running',
    };
    params.onEvent?.({ type: 'tool.start', step: runningStep });

    if (descriptor.tool.executionTarget === 'client' && descriptor.appId !== 'system') {
      const clientAction: AiClientAction = {
        type: 'client.tool',
        appId: descriptor.appId,
        toolId: descriptor.tool.id,
        args: parsedArgs,
        title: descriptor.tool.title,
      };
      if (nextClientActions.length < 8) {
        nextClientActions.push(clientAction);
      }
      const doneStep: AiAgentToolStep = {
        ...runningStep,
        status: 'completed',
        summary: `已向「${descriptor.appName}」前端窗口下发指令`,
      };
      nextSteps.push(doneStep);
      params.onEvent?.({
        type: 'tool.result',
        step: doneStep,
        clientActions: [clientAction],
      });
      nextMessages.push({
        role: 'tool',
        toolCallId: tc.id,
        name: tc.name,
        content: JSON.stringify({ ok: true, summary: doneStep.summary }),
      });
      continue;
    }

    const phase = descriptor.tool.kind === 'mutation' ? 'plan' : 'query';
    const outcome = await params.toolBroker.executeTool(
      {
        actorUserId: params.actorUserId,
        toolId: descriptor.tool.id,
        phase,
        input: parsedArgs,
        activeContext: params.activeContext,
        audienceScope: params.audienceScope,
        actorProof: params.actorProof,
      },
      params.signal
    );

    const maxDeliverableChars = computeMaxDeliverableChars({
      budget: params.budget,
      evidenceBytesUsed,
      currentMessages: nextMessages,
      usage: params.usage,
    });
    const reconciled = reconcileToolEvidenceAndOutput({
      toolId: descriptor.tool.id,
      outcome,
      maxDeliverableChars,
    });
    evidenceBytesUsed += reconciled.consumedBytes;
    for (const receipt of reconciled.receipts) {
      if (nextEvidenceReceipts.length < 24) {
        nextEvidenceReceipts.push(receipt);
      }
    }

    const isPendingConfirm =
      outcome.ok &&
      descriptor.tool.kind === 'mutation' &&
      reconciled.uiOutput?.renderer === 'mutation-plan';
    if (isPendingConfirm) {
      nextAwaitingConfirmation = true;
      mutationPlanCount += 1;
    }

    const finishedStep: AiAgentToolStep = {
      ...runningStep,
      status: !outcome.ok
        ? 'error'
        : isPendingConfirm
          ? 'awaiting_confirmation'
          : 'completed',
      summary: reconciled.reconciledSummary,
    };
    nextSteps.push(finishedStep);
    if (reconciled.uiOutput && nextOutputs.length < 12) {
      nextOutputs.push(reconciled.uiOutput);
    }
    for (const action of outcome.clientActions) {
      if (nextClientActions.length < 8) {
        nextClientActions.push(action);
      }
    }

    params.onEvent?.({
      type: 'tool.result',
      step: finishedStep,
      ...(reconciled.uiOutput ? { output: reconciled.uiOutput } : {}),
      ...(outcome.clientActions.length > 0 ? { clientActions: outcome.clientActions } : {}),
    });

    const hasStructuredEvidence = reconciled.deliveredEvidenceForModel.length > 0;
    const toolMessagePayload: Record<string, unknown> = {
      ok: outcome.ok,
      phase,
      awaitingUserConfirmation: isPendingConfirm,
      summary: reconciled.reconciledSummary,
      ...(reconciled.reconciledData ? { data: reconciled.reconciledData } : {}),
      ...(hasStructuredEvidence ? { evidence: reconciled.deliveredEvidenceForModel } : {}),
      ...(reconciled.uiOutput
        ? {
            outputSummary: summarizeRichOutputForModel(reconciled.uiOutput, {
              hasStructuredEvidence,
              maxMarkdownChars: maxDeliverableChars,
            }),
          }
        : {}),
    };

    nextMessages.push({
      role: 'tool',
      toolCallId: tc.id,
      name: tc.name,
      content: JSON.stringify(toolMessagePayload),
    });
  }

  return {
    messages: nextMessages,
    steps: nextSteps,
    outputs: nextOutputs,
    clientActions: nextClientActions,
    evidenceReceipts: nextEvidenceReceipts,
    evidenceBytesUsed,
    mutationPlanCount,
    legacyAction: nextLegacyAction,
    awaitingConfirmation: nextAwaitingConfirmation,
    toolBudgetExhausted,
    budgetTruncated,
    budgetNotice,
  };
}
