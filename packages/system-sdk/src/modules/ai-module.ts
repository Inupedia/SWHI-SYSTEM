import {
  AiAvailabilitySchema,
  AiClientToolResultPayloadSchema,
  AiExecuteClientToolEventSchema,
  AiOpenHubPayloadSchema,
  type AiAvailability,
  type AiOpenHubPayload,
  type WorkspaceContextRef,
} from '@swhi/system-contracts';
import { WorkspaceSdkError } from '../errors.js';
import {
  createAiBridgeClient,
  type AiBridgeClient,
  type AiHttpTransportOptions,
} from '../transport/http-ai-transport.js';
import type { RpcTransport } from '../transport/port-transport.js';

export interface ClientAiToolExecutionContext {
  readonly invocationId: string;
  readonly activeContext: WorkspaceContextRef | null;
}

export interface ClientAiToolExecutionOutcome {
  readonly ok?: boolean;
  readonly summary: string;
  readonly data?: Record<string, unknown>;
}

export type ClientAiToolHandler = (
  args: Record<string, unknown>,
  context: ClientAiToolExecutionContext
) => Promise<ClientAiToolExecutionOutcome> | ClientAiToolExecutionOutcome;

export interface AiSdk extends AiBridgeClient {
  /** Queries whether AI is configured and enabled for the current app under platform policy. */
  getAvailability(): Promise<AiAvailability>;
  /** Opens or focuses the standalone `ai.workspace` hub at an optional relative route. */
  openHub(input?: AiOpenHubPayload): Promise<void>;
  /**
   * Registers client-side AI tool handlers (`executionTarget: 'client'`) invoked by Host
   * over `MessagePort`. Returns an unsubscribe function that removes the registered tools.
   */
  registerTools(handlers: Readonly<Record<string, ClientAiToolHandler>>): () => void;
}

export interface AiModuleInternal {
  readonly api: AiSdk;
  dispose(): void;
}

export function createAiModule(
  transport: RpcTransport,
  aiBridgeOptions?: AiHttpTransportOptions
): AiModuleInternal {
  const aiHttp = createAiBridgeClient(aiBridgeOptions);
  const handlers = new Map<string, ClientAiToolHandler>();

  const unsubClientTool = transport.onEvent('ai.executeClientTool', (raw) => {
    const parsed = AiExecuteClientToolEventSchema.safeParse(raw);
    if (!parsed.success) return;
    const { invocationId, toolId, args, activeContext } = parsed.data;
    const handler = handlers.get(toolId);
    if (!handler) {
      void transport
        .request(
          'ai.clientToolResult',
          AiClientToolResultPayloadSchema.parse({
            invocationId,
            ok: false,
            summary: `未在当前前端窗口注册工具 ${toolId}`,
          })
        )
        .catch(() => {});
      return;
    }

    void Promise.resolve()
      .then(() =>
        handler(args, {
          invocationId,
          activeContext: activeContext ?? null,
        })
      )
      .then((outcome) => {
        const payload = AiClientToolResultPayloadSchema.parse({
          invocationId,
          ok: outcome.ok ?? true,
          summary: outcome.summary.trim().slice(0, 600) || '客户端工具已执行',
          ...(outcome.data ? { data: outcome.data } : {}),
        });
        return transport.request('ai.clientToolResult', payload);
      })
      .catch((err) => {
        const message =
          err instanceof Error && err.message.trim()
            ? err.message.trim().slice(0, 400)
            : '客户端工具执行失败';
        return transport.request('ai.clientToolResult', {
          invocationId,
          ok: false,
          summary: message,
        });
      })
      .catch(() => {});
  });

  return {
    api: {
      ...aiHttp,
      async getAvailability() {
        const raw = await transport.request('ai.getAvailability');
        return AiAvailabilitySchema.parse(raw);
      },
      async openHub(input: AiOpenHubPayload = {}) {
        const parsed = AiOpenHubPayloadSchema.safeParse(input);
        if (!parsed.success) {
          throw new WorkspaceSdkError(
            'INVALID_ARGUMENT',
            parsed.error.issues[0]?.message ?? 'Invalid ai.openHub payload'
          );
        }
        await transport.request('ai.openHub', parsed.data);
      },
      registerTools(nextHandlers) {
        const keys = Object.keys(nextHandlers);
        for (const key of keys) {
          const fn = nextHandlers[key];
          if (typeof fn === 'function') {
            handlers.set(key, fn);
          }
        }
        return () => {
          for (const key of keys) {
            if (handlers.get(key) === nextHandlers[key]) {
              handlers.delete(key);
            }
          }
        };
      },
    },
    dispose() {
      handlers.clear();
      unsubClientTool();
    },
  };
}
