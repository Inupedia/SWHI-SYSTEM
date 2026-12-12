import { DeepSeekHarness } from '@deepseek-ai/dsh-sdk-client';
import type { HarnessNotification } from '@deepseek-ai/dsh-sdk-client';
import type { SdkPromptContentBlock } from '@deepseek-ai/dsh-sdk-client';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { UsageSummary } from './types.js';
import { readModelUsageDelta } from './usage-budget.js';

export interface AgentUsage extends UsageSummary {
  skillsUsed: string[];
  subagentSessions: string[];
  toolCalls: number;
}

export interface RunAgentOptions {
  dshHome: string;
  workspace: string;
  patchPath: string;
  provider: string;
  model: string;
  modelBaseUrl?: string;
  imageInput?: boolean;
  apiKey: string;
  input: string | SdkPromptContentBlock[];
  sessionId?: string;
  maxTokens?: number;
  /** Overall phase bound; also used as the default request timeout. */
  timeoutMs: number;
  /** Per-provider-request bound so one stalled model call cannot hang a phase. */
  requestTimeoutMs?: number;
  signal: AbortSignal;
  onSessionId?: (sessionId: string) => void;
  onNotification?: (notification: HarnessNotification) => void;
  onMetrics?: (fields: Record<string, unknown>) => void;
  onHarness?: (harness: DeepSeekHarness | null) => void;
  /** Per-job HOME/TMPDIR and Landlock allowlist. */
  jobHome?: string;
  rwPaths?: string[];
  roPaths?: string[];
  dshBin?: string;
}

export interface AgentRunResult {
  sessionId: string;
  finalResponse: string;
  finishReason: string | null;
  usage: AgentUsage;
  notifications: HarnessNotification[];
  events: unknown[];
}

export class ProviderUnavailableError extends Error {
  constructor(detail?: string) {
    const clean = detail?.replace(/sk-[a-zA-Z0-9_-]{8,}/g, '[REDACTED]').replace(/\s+/g, ' ').trim().slice(0, 180);
    super(clean ? `模型服务暂时不可用（${clean}），工作区和检查点已保留` : '模型服务暂时不可用，工作区和检查点已保留');
  }
}

export class ProviderAuthError extends Error {
  constructor() {
    super('模型服务拒绝认证，请检查应用工厂的 API Key 和模型权限');
  }
}

export function needsSessionHandoff(error: unknown): boolean {
  return (
    error instanceof Error &&
    /context[_ ]length[_ ]exceeded|context[_ ]window[_ ]exceeded|maximum context length|prompt is too long|range of input length|input length.{0,32}exceed|input[_ ]tokens.{0,24}exceed|tokens?.{0,24}(?:limit|exceed|too (?:large|long|many))|max_tokens.{0,24}exceed|context (?:window|limit).{0,24}(?:exceeded|too (?:large|long))|session (?:not found|does not exist)|SESSION_NOT_FOUND/i.test(
      error.message
    )
  );
}

export class AgentAbortedError extends Error {
  constructor(readonly reason: string) {
    super(`Agent run aborted: ${reason}`);
  }
}

// The DSH process owns the provider key. Keep procfs inaccessible so same-UID
// sessions cannot recover another process's environment or file descriptors.
export const DSH_LANDLOCK_READ_ROOTS = ['/app', '/usr', '/lib', '/bin', '/sbin', '/etc', '/dev', '/sys', '/ms-playwright'] as const;

function childEnv(apiKey: string, options: RunAgentOptions): NodeJS.ProcessEnv {
  const home = options.jobHome ?? process.env.HOME ?? '/tmp';
  return {
    PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin',
    HOME: home,
    TMPDIR: options.jobHome ? `${options.jobHome}/tmp` : process.env.TMPDIR ?? '/tmp',
    LANG: process.env.LANG ?? 'C.UTF-8',
    NODE_ENV: process.env.NODE_ENV ?? 'production',
    ...(options.modelBaseUrl ? { FACTORY_PROVIDER_API_KEY: apiKey } : { DEEPSEEK_API_KEY: apiKey }),
    DSH_PERMISSION_MODE: 'danger-full-access',
    NO_COLOR: '1',
    FACTORY_REAL_DSH_BIN:
      process.env.FACTORY_REAL_DSH_BIN ?? '/app/node_modules/@deepseek-ai/dsh/lib/bin.js',
    FACTORY_LANDLOCK_EXEC: process.env.FACTORY_LANDLOCK_EXEC ?? '/usr/local/bin/landlock-exec',
    FACTORY_LANDLOCK_RO: [...DSH_LANDLOCK_READ_ROOTS, ...(options.roPaths ?? [])].join(':'),
    FACTORY_LANDLOCK_RW: (options.rwPaths ?? []).join(':'),
  };
}

function extractUsage(notifications: HarnessNotification[]): AgentUsage {
  const usage: AgentUsage = {
    modelCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    subagents: 0,
    skillsUsed: [],
    subagentSessions: [],
    toolCalls: 0,
  };
  const skills = new Set<string>();
  const pendingSkillCalls = new Map<string, string>();
  for (const notification of notifications) {
    if (notification.method === 'subagent.started') {
      usage.subagents += 1;
      const childSessionId = notification.params.childSessionId;
      if (typeof childSessionId === 'string') usage.subagentSessions.push(childSessionId);
      continue;
    }
    if (notification.method !== 'session.event') continue;
    const event = notification.params.event as
      | { type?: string; data?: Record<string, unknown> }
      | undefined;
    if (!event?.type) continue;
    const modelDelta = readModelUsageDelta(notification);
    if (modelDelta) {
      usage.modelCalls += modelDelta.modelCalls;
      usage.inputTokens += modelDelta.inputTokens;
      usage.outputTokens += modelDelta.outputTokens;
      usage.totalTokens += modelDelta.totalTokens;
    }
    if (event.type === 'tool/call') {
      usage.toolCalls += 1;
      const name = event.data?.name;
      if (name === 'skill') {
        try {
          const args = JSON.parse(String(event.data?.arguments ?? '{}')) as { name?: string };
          const callId = typeof event.data?.callId === 'string' ? event.data.callId : '';
          if (args.name && callId) pendingSkillCalls.set(callId, args.name);
        } catch {
          // ignore malformed tool args
        }
      }
    } else if (event.type === 'tool/result') {
      const message = event.data?.message as
        | { toolCallId?: unknown; source?: { callId?: unknown }; isError?: unknown; content?: unknown }
        | undefined;
      if (!message) continue;
      const callId =
        typeof message.toolCallId === 'string'
          ? message.toolCallId
          : typeof message.source?.callId === 'string'
            ? message.source.callId
            : '';
      const requestedName = pendingSkillCalls.get(callId);
      pendingSkillCalls.delete(callId);
      if (!requestedName || message.isError === true || event.data?.error !== undefined) continue;
      const content = Array.isArray(message.content)
        ? message.content
            .filter((block): block is { type: string; text: string } =>
              Boolean(
                block && typeof block === 'object' &&
                (block as { type?: unknown }).type === 'text' &&
                typeof (block as { text?: unknown }).text === 'string'
              )
            )
            .map((block) => block.text)
            .join('\n')
        : '';
      if (!/^[a-z0-9-]+$/.test(requestedName)) continue;
      const bodyStart = content.indexOf('<skill_instructions>');
      const bodyEnd = content.indexOf('</skill_instructions>', bodyStart + 20);
      if (
        content.includes(`<skill_content name="${requestedName}">`) &&
        bodyStart >= 0 && bodyEnd > bodyStart + 20
      ) skills.add(requestedName);
    } else if (event.type === 'user/message') {
      const message = event.data?.message as
        | { source?: { kind?: unknown; name?: unknown; form?: unknown }; content?: unknown }
        | undefined;
      if (!message) continue;
      const source = message.source;
      if (!source) continue;
      const skillName = typeof source.name === 'string' ? source.name : '';
      if (
        source.kind === 'skill-invocation' &&
        source.form === 'instructions' &&
        /^[a-z0-9-]+$/.test(skillName) &&
        Array.isArray(message.content) &&
        message.content.some((block) =>
          Boolean(
            block && typeof block === 'object' &&
            (block as { type?: unknown }).type === 'text' &&
            typeof (block as { text?: unknown }).text === 'string' &&
            String((block as { text: string }).text).includes(`<skill_content name="${skillName}">`)
          )
        )
      ) {
        skills.add(skillName);
      }
    }
  }
  usage.skillsUsed = [...skills].sort();
  return usage;
}

function defaultMaxTokensForModel(model: string): number {
  const lower = model.toLowerCase();
  if (/^deepseek-(?:chat|v3)(?:$|[-.])/.test(lower)) return 8_192;
  return 16_384;
}

function defaultContextWindowForModel(model: string): number {
  const lower = model.toLowerCase();
  if (/^deepseek/.test(lower)) return 128_000;
  if (/^qwen/.test(lower)) return 128_000;
  if (/^kimi/.test(lower)) return 128_000;
  if (/^glm/.test(lower)) return 128_000;
  return 128_000;
}

export async function runAgent(options: RunAgentOptions): Promise<AgentRunResult> {
  if (!options.modelBaseUrl) return runWithPatches(options, [options.patchPath]);
  const temp = await mkdtemp(path.join(tmpdir(), 'factory-model-'));
  try {
    const modelPatch = path.join(temp, 'provider.yml');
    const maxTokens = options.maxTokens ?? defaultMaxTokensForModel(options.model);
    await writeFile(modelPatch, JSON.stringify([
      {
        id: 'llm-pi-ai',
        config: {
          providers: {
            [options.provider]: {
              api: 'openai-completions',
              baseURL: options.modelBaseUrl,
              apiKeyEnv: 'FACTORY_PROVIDER_API_KEY',
              timeoutMs: Math.max(1, Math.min(options.timeoutMs, options.requestTimeoutMs ?? 360_000)),
              compat: {
                supportsDeveloperRole: false,
                supportsReasoningEffort: false,
                supportsStore: false,
                maxTokensField: 'max_tokens',
              },
              models: [{
                id: options.model,
                contextWindow: defaultContextWindowForModel(options.model),
                maxTokens,
                input: options.imageInput ? ['text', 'image'] : ['text'],
              }],
            },
          },
        },
      },
      { id: 'agent-default-model', config: { provider: options.provider, model: options.model } },
    ]), { mode: 0o644 });
    return await runWithPatches(
      { ...options, maxTokens, roPaths: [...(options.roPaths ?? []), modelPatch] },
      [options.patchPath, modelPatch]
    );
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

async function runWithPatches(options: RunAgentOptions, patches: string[]): Promise<AgentRunResult> {
  if (options.signal.aborted) {
    throw new AgentAbortedError(String(options.signal.reason ?? 'cancelled'));
  }
  const effectiveMaxTokens = options.maxTokens ?? defaultMaxTokensForModel(options.model);
  // Per-HTTP-request timeout is enforced inside llm-pi-ai (options.requestTimeoutMs).
  // The SDK harness RPC spans the entire multi-turn session.run(), so give it the full phase timeout.
  const rpcTimeoutMs = Math.max(options.timeoutMs, options.requestTimeoutMs ?? 360_000);
  const harness = new DeepSeekHarness({
    profile: 'sdk',
    dshHome: options.dshHome,
    patches,
    cwd: options.workspace,
    processCwd: options.workspace,
    provider: options.provider,
    model: options.model,
    maxTokens: effectiveMaxTokens,
    requestTimeoutMs: Math.max(1, rpcTimeoutMs),
    dshBin: options.dshBin ?? '/opt/app-factory/landlock-wrapper.cjs',
    env: childEnv(options.apiKey, options),
  });
  options.onHarness?.(harness);

  const started = Date.now();
  let outcome = 'error';
  const notifications: HarnessNotification[] = [];
  let abortReason: string | null = null;
  const abortHandler = () => {
    abortReason = String(options.signal.reason ?? 'cancelled');
    void harness.close().catch(() => {});
  };
  options.signal.addEventListener('abort', abortHandler, { once: true });

  try {
    let session;
    if (options.sessionId) {
      session = await harness.resumeSession(options.sessionId);
    } else {
      session = harness.session();
    }
    let reportedSessionId = options.sessionId ?? '';
    const reportSession = (candidate: unknown) => {
      if (typeof candidate === 'string' && candidate.length >= 8 && candidate !== reportedSessionId) {
        reportedSessionId = candidate;
        options.onSessionId?.(candidate);
      }
    };
    reportSession((session as { sessionId?: unknown; id?: unknown }).sessionId ?? (session as { id?: unknown }).id);
    const result = await session.run(options.input, {
      onNotification: (notification) => {
        notifications.push(notification);
        const params = notification.params as { sessionId?: unknown } | undefined;
        reportSession(params?.sessionId);
        options.onNotification?.(notification);
      },
    });
    reportSession(result.sessionId);
    if (result.finishReason === 'error') {
      if (needsSessionHandoff(new Error(result.finalResponse))) throw new Error('context_length_exceeded');
      if (/invalid api key|authentication failed|HTTP (?:401|403)\b/i.test(result.finalResponse)) throw new ProviderAuthError();
      throw new ProviderUnavailableError(result.finalResponse);
    }
    outcome = result.finishReason ?? 'completed';
    return {
      sessionId: result.sessionId,
      finalResponse: result.finalResponse,
      finishReason: result.finishReason,
      usage: extractUsage(notifications),
      notifications,
      events: result.events,
    };
  } catch (error) {
    if (abortReason || options.signal.aborted) {
      throw new AgentAbortedError(abortReason ?? String(options.signal.reason ?? 'cancelled'));
    }
    if (error instanceof Error && /invalid api key|authentication failed|HTTP (?:401|403)\b/i.test(error.message)) {
      throw new ProviderAuthError();
    }
    if (error instanceof Error && /ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|UND_ERR_|fetch failed|socket hang up|request timed out|rate.limit|overloaded|terminated|HTTP (?:429|500|502|503|504|529)\b/i.test(error.message)) {
      throw new ProviderUnavailableError(error.message);
    }
    throw error;
  } finally {
    options.onMetrics?.({
      kind: 'turn', model: options.model, elapsedMs: Date.now() - started,
      outcome: options.signal.aborted ? 'aborted' : outcome,
      resumed: Boolean(options.sessionId), promptBytes: Buffer.byteLength(JSON.stringify(options.input)),
    });
    options.signal.removeEventListener('abort', abortHandler);
    options.onHarness?.(null);
    await harness.close().catch(() => {});
  }
}
