import type {
  AiAgentToolStep,
  AiChatMessage,
  AiRuntimeBudget,
  AiToolDefinition,
  AiUsageCounters,
} from '@swhi/system-contracts';

const MIN_COMPLETION_TOKENS = 16;
const DEFAULT_MAX_SINGLE_COMPLETION_TOKENS = 4_096;
const DEFAULT_MAX_TOOL_CALLS = 12;
const HARD_SCHEMA_MAX_TOOL_STEPS = 16;
const DEFAULT_MAX_MUTATION_PLANS = 4;
const DEFAULT_MAX_EVIDENCE_BYTES = 64 * 1024;
const DEFAULT_DEADLINE_MS = 120_000;

export interface ResolvedRuntimeBudget {
  readonly maxModelCalls: number;
  readonly maxToolCalls: number;
  readonly maxMutationPlans: number;
  readonly maxInputTokens: number;
  readonly maxOutputTokens: number;
  readonly maxTotalTokens: number;
  readonly maxEvidenceBytes: number;
  readonly deadlineMs: number;
}

export function resolveEffectiveRuntimeBudget(params: {
  maxSteps?: number;
  maxModelCalls?: number;
  maxTokensBudget?: number;
  deadlineMinutes?: number;
  runtimeBudget?: Partial<AiRuntimeBudget>;
}): ResolvedRuntimeBudget {
  const stepCap = Math.min(Math.max(1, params.maxSteps ?? 5), 10);
  const policyCalls =
    params.maxModelCalls && params.maxModelCalls > 0 ? params.maxModelCalls : stepCap;
  const requestedCalls = params.runtimeBudget?.maxModelCalls ?? Math.min(stepCap, policyCalls);
  const maxModelCalls = Math.min(Math.max(1, requestedCalls), policyCalls, 30);

  const requestedTools = params.runtimeBudget?.maxToolCalls ?? DEFAULT_MAX_TOOL_CALLS;
  const maxToolCalls = Math.min(
    Math.max(0, requestedTools),
    HARD_SCHEMA_MAX_TOOL_STEPS
  );

  const maxMutationPlans = Math.min(
    Math.max(0, params.runtimeBudget?.maxMutationPlans ?? DEFAULT_MAX_MUTATION_PLANS),
    8
  );
  const maxTotalTokens =
    params.maxTokensBudget && params.maxTokensBudget > 0 ? params.maxTokensBudget : 0;
  const maxInputTokens = Math.max(0, params.runtimeBudget?.maxInputTokens ?? 0);
  const maxOutputTokens = Math.min(
    16_384,
    Math.max(
      MIN_COMPLETION_TOKENS,
      params.runtimeBudget?.maxOutputTokens && params.runtimeBudget.maxOutputTokens > 0
        ? params.runtimeBudget.maxOutputTokens
        : DEFAULT_MAX_SINGLE_COMPLETION_TOKENS
    )
  );
  const maxEvidenceBytes = Math.min(
    512 * 1024,
    Math.max(2_048, params.runtimeBudget?.maxEvidenceBytes ?? DEFAULT_MAX_EVIDENCE_BYTES)
  );
  const policyDeadlineMs =
    params.deadlineMinutes && params.deadlineMinutes > 0
      ? params.deadlineMinutes * 60_000
      : DEFAULT_DEADLINE_MS;
  const deadlineMs = Math.min(
    600_000,
    Math.max(2_000, params.runtimeBudget?.deadlineMs ?? policyDeadlineMs)
  );

  return {
    maxModelCalls,
    maxToolCalls,
    maxMutationPlans,
    maxInputTokens,
    maxOutputTokens,
    maxTotalTokens,
    maxEvidenceBytes,
    deadlineMs,
  };
}

/**
 * Conservative BPE token estimator calibrated across GPT-4o, DeepSeek-V3, and Qwen2.5:
 * ~0.26 tokens per ASCII character and ~0.62 tokens per non-ASCII / CJK character.
 */
export function estimateTextTokens(text: string): number {
  if (!text) return 0;
  let ascii = 0;
  let nonAscii = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) <= 0x7f) {
      ascii += 1;
    } else {
      nonAscii += 1;
    }
  }
  return Math.ceil(ascii * 0.26 + nonAscii * 0.62);
}

export function estimateModelRequestInputTokens(
  messages: readonly AiChatMessage[],
  tools?: readonly AiToolDefinition[]
): number {
  let tokens = 6;
  for (const msg of messages) {
    tokens += 4 + estimateTextTokens(msg.content);
    if (msg.name) tokens += estimateTextTokens(msg.name);
    if (msg.toolCalls && msg.toolCalls.length > 0) {
      for (const tc of msg.toolCalls) {
        tokens += 6 + estimateTextTokens(tc.name) + estimateTextTokens(tc.argumentsJson);
      }
    }
  }
  if (tools && tools.length > 0) {
    tokens += 12;
    for (const tool of tools) {
      tokens +=
        8 +
        estimateTextTokens(tool.name) +
        estimateTextTokens(tool.description) +
        Math.ceil(JSON.stringify(tool.parameters ?? {}).length * 0.22);
    }
  }
  return tokens;
}

export interface PlannedModelCallBudget {
  allowCall: boolean;
  maxCompletionTokens?: number;
  estimatedInputTokens: number;
  remainingTokens: number | null;
  blockNotice?: string;
}

/**
 * Pre-call hard token & context budget planner:
 * - Separates single-call `maxInputTokens` (context ceiling), single-call `maxOutputTokens`
 *   (generation ceiling), and cumulative `hardTokenCap` (task total budget).
 * - Reserves safety margin for tokenizer approximation variance and minimum completion output.
 */
export function planNextModelCallBudget(params: {
  hardTokenCap: number;
  maxInputTokens?: number;
  maxOutputTokens?: number;
  currentTotalTokens: number;
  messages: readonly AiChatMessage[];
  tools?: readonly AiToolDefinition[];
}): PlannedModelCallBudget {
  const estimatedInputTokens = estimateModelRequestInputTokens(params.messages, params.tools);
  const perCallOutputCap =
    params.maxOutputTokens && params.maxOutputTokens > 0
      ? params.maxOutputTokens
      : DEFAULT_MAX_SINGLE_COMPLETION_TOKENS;

  if (params.maxInputTokens && params.maxInputTokens > 0 && estimatedInputTokens > params.maxInputTokens) {
    return {
      allowCall: false,
      estimatedInputTokens,
      remainingTokens:
        params.hardTokenCap > 0 ? params.hardTokenCap - params.currentTotalTokens : null,
      blockNotice: `单轮模型输入上下文超出上限（预估输入 ${estimatedInputTokens} Token > 上下文限制 ${params.maxInputTokens} Token），已停止请求并提示分段处理。`,
    };
  }

  if (params.hardTokenCap <= 0) {
    return {
      allowCall: true,
      ...(params.maxOutputTokens && params.maxOutputTokens > 0
        ? { maxCompletionTokens: perCallOutputCap }
        : {}),
      estimatedInputTokens,
      remainingTokens: null,
    };
  }

  const remainingTokens = params.hardTokenCap - params.currentTotalTokens;
  const safetyHeadroom = Math.min(64, Math.max(0, Math.floor(estimatedInputTokens * 0.05)));
  if (remainingTokens < estimatedInputTokens + MIN_COMPLETION_TOKENS) {
    return {
      allowCall: false,
      estimatedInputTokens,
      remainingTokens,
      blockNotice: `单任务剩余 Token 预算不足（已用 ${params.currentTotalTokens}/${params.hardTokenCap}，本轮预估输入约 ${estimatedInputTokens} Token + 最小输出预留 ${MIN_COMPLETION_TOKENS} Token），已在调用前零超支停机。`,
    };
  }

  const availableCompletion = Math.max(
    MIN_COMPLETION_TOKENS,
    remainingTokens - estimatedInputTokens - safetyHeadroom
  );
  const maxCompletionTokens = Math.min(perCallOutputCap, availableCompletion);
  return {
    allowCall: true,
    maxCompletionTokens,
    estimatedInputTokens,
    remainingTokens,
  };
}

export function synthesizeBudgetFinalizeOutput(params: {
  usage: AiUsageCounters;
  hardTokenCap: number;
  hardCallCap: number;
  existingNotice: string;
  finalContent: string;
  steps: readonly AiAgentToolStep[];
}): { synthesized: string; notice: string; streamDelta: string } {
  const hitTokens = params.hardTokenCap > 0 && params.usage.totalTokens >= params.hardTokenCap;
  const notice =
    params.existingNotice ||
    (hitTokens
      ? `已达单任务 Token 硬预算上限（${params.usage.totalTokens}/${params.hardTokenCap}），已零超额停机并保留全部已完成工具结果。`
      : `已达单任务模型请求次数上限（${params.usage.modelCalls}/${params.hardCallCap}），已零超额停机并保留全部已完成工具结果。`);
  const stepLines = params.steps
    .map((s) => `- **${s.appName} · ${s.title}**：${s.summary ?? '已执行'}`)
    .join('\n');
  const trimmed = params.finalContent.trim();
  const fallbackBody =
    stepLines || (params.steps.length > 0 ? '已完成工具调用。' : '当前请求预算不足以继续调用模型。');
  const synthesized = [trimmed, fallbackBody, `> ${notice}`].filter(Boolean).join('\n\n');
  const bodyPart = stepLines || (params.steps.length > 0 ? '已完成工具调用。' : '');
  const streamDelta = trimmed
    ? `\n\n${[bodyPart, `> ${notice}`].filter(Boolean).join('\n\n')}`
    : synthesized;
  return { synthesized, notice, streamDelta };
}
