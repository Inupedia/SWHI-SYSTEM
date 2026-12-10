import { DeepSeekHarness } from '@deepseek-ai/dsh-sdk-client';
import type { HarnessNotification } from '@deepseek-ai/dsh-sdk-client';
import type { SdkPromptContentBlock } from '@deepseek-ai/dsh-sdk-client';
import type { UsageSummary } from './types.js';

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
  apiKey: string;
  input: string | SdkPromptContentBlock[];
  sessionId?: string;
  maxTokens?: number;
  timeoutMs: number;
  signal: AbortSignal;
  onNotification?: (notification: HarnessNotification) => void;
  onHarness?: (harness: DeepSeekHarness | null) => void;
  /** Per-job HOME/TMPDIR and Landlock allowlist. */
  jobHome?: string;
  rwPaths?: string[];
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

export class AgentAbortedError extends Error {
  constructor(readonly reason: string) {
    super(`Agent run aborted: ${reason}`);
  }
}

const LANDLOCK_RO = '/app:/opt:/usr:/lib:/lib64:/bin:/sbin:/etc:/dev:/proc:/sys:/run';

function childEnv(apiKey: string, options: RunAgentOptions): NodeJS.ProcessEnv {
  const home = options.jobHome ?? process.env.HOME ?? '/tmp';
  return {
    PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin',
    HOME: home,
    TMPDIR: options.jobHome ? `${options.jobHome}/tmp` : process.env.TMPDIR ?? '/tmp',
    LANG: process.env.LANG ?? 'C.UTF-8',
    NODE_ENV: process.env.NODE_ENV ?? 'production',
    DEEPSEEK_API_KEY: apiKey,
    DSH_PERMISSION_MODE: 'danger-full-access',
    NO_COLOR: '1',
    FACTORY_REAL_DSH_BIN:
      process.env.FACTORY_REAL_DSH_BIN ?? '/app/node_modules/@deepseek-ai/dsh/lib/bin.js',
    FACTORY_LANDLOCK_EXEC: process.env.FACTORY_LANDLOCK_EXEC ?? '/usr/local/bin/landlock-exec',
    FACTORY_LANDLOCK_RO: LANDLOCK_RO,
    FACTORY_LANDLOCK_RW: (options.rwPaths ?? []).join(':'),
  };
}

function extractUsage(notifications: HarnessNotification[]): AgentUsage {
  const usage: AgentUsage = {
    modelCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    subagents: 0,
    skillsUsed: [],
    subagentSessions: [],
    toolCalls: 0,
  };
  const skills = new Set<string>();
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
    if (event.type === 'assistant/message') {
      const eventUsage = (event.data?.usage ?? (event.data?.message as
        | { usage?: { inputTokens?: number; outputTokens?: number } }
        | undefined)?.usage) as
        | { inputTokens?: number; outputTokens?: number }
        | undefined;
      if (eventUsage) {
        usage.modelCalls += 1;
        usage.inputTokens += Number(eventUsage.inputTokens ?? 0);
        usage.outputTokens += Number(eventUsage.outputTokens ?? 0);
      }
    } else if (event.type === 'tool/call') {
      usage.toolCalls += 1;
      const name = event.data?.name;
      if (name === 'skill') {
        try {
          const args = JSON.parse(String(event.data?.arguments ?? '{}')) as { name?: string };
          if (args.name) skills.add(args.name);
        } catch {
          // ignore malformed tool args
        }
      }
    }
  }
  usage.skillsUsed = [...skills].sort();
  return usage;
}

export async function runAgent(options: RunAgentOptions): Promise<AgentRunResult> {
  if (options.signal.aborted) {
    throw new AgentAbortedError(String(options.signal.reason ?? 'cancelled'));
  }
  const harness = new DeepSeekHarness({
    profile: 'sdk',
    dshHome: options.dshHome,
    patches: [options.patchPath],
    cwd: options.workspace,
    processCwd: options.workspace,
    provider: options.provider,
    model: options.model,
    maxTokens: options.maxTokens ?? 16_384,
    requestTimeoutMs: Math.max(60_000, options.timeoutMs),
    dshBin: options.dshBin ?? '/opt/app-factory/landlock-wrapper.cjs',
    env: childEnv(options.apiKey, options),
  });
  options.onHarness?.(harness);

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
    const result = await session.run(options.input, {
      onNotification: (notification) => {
        notifications.push(notification);
        options.onNotification?.(notification);
      },
    });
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
    throw error;
  } finally {
    options.signal.removeEventListener('abort', abortHandler);
    options.onHarness?.(null);
    await harness.close().catch(() => {});
  }
}
