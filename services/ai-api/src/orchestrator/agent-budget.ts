import type {
  AiAgentToolStep,
  AiChatMessage,
  AiToolDefinition,
  AiUsageCounters,
} from '@swhi/system-contracts';

const MIN_COMPLETION_TOKENS = 16;
const MAX_SINGLE_CALL_COMPLETION_TOKENS = 4_096;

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
 * Pre-call hard token budget planner:
 * - Estimates prompt + tool-schema input tokens before hitting the upstream provider.
 * - Reserves at least `MIN_COMPLETION_TOKENS` for output; blocks the call upfront if
 *   remaining budget cannot cover `estimatedInputTokens + MIN_COMPLETION_TOKENS`.
 * - Caps upstream `max_tokens` (`maxCompletionTokens`) to `remainingTokens - estimatedInputTokens`
 *   (bounded by provider-safe `4096`) so a single generation cannot silently exceed `hardTokenCap`.
 */
export function planNextModelCallBudget(params: {
  hardTokenCap: number;
  currentTotalTokens: number;
  messages: readonly AiChatMessage[];
  tools?: readonly AiToolDefinition[];
}): PlannedModelCallBudget {
  const estimatedInputTokens = estimateModelRequestInputTokens(params.messages, params.tools);
  if (params.hardTokenCap <= 0) {
    return {
      allowCall: true,
      estimatedInputTokens,
      remainingTokens: null,
    };
  }

  const remainingTokens = params.hardTokenCap - params.currentTotalTokens;
  if (remainingTokens < estimatedInputTokens + MIN_COMPLETION_TOKENS) {
    return {
      allowCall: false,
      estimatedInputTokens,
      remainingTokens,
      blockNotice: `单任务剩余 Token 预算不足（已用 ${params.currentTotalTokens}/${params.hardTokenCap}，本轮预估输入约 ${estimatedInputTokens} Token + 最小输出预留 ${MIN_COMPLETION_TOKENS} Token），已在调用前零超支停机。`,
    };
  }

  const maxCompletionTokens = Math.min(
    MAX_SINGLE_CALL_COMPLETION_TOKENS,
    Math.max(MIN_COMPLETION_TOKENS, remainingTokens - estimatedInputTokens)
  );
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

