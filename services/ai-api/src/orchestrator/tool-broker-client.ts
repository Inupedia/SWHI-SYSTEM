import {
  AiToolCatalogResponseSchema,
  AiToolExecutionResultSchema,
  type AiActiveWorkspaceContext,
  type AiToolCatalogResponse,
  type AiToolExecutionPhase,
  type AiToolExecutionResult,
} from '@swhi/system-contracts';

export interface AiToolBrokerAdapter {
  fetchCatalog(actorUserId: string, signal?: AbortSignal): Promise<AiToolCatalogResponse>;
  executeTool(
    input: {
      actorUserId: string;
      toolId: string;
      phase: AiToolExecutionPhase;
      input: Record<string, unknown>;
      activeContext: AiActiveWorkspaceContext | null;
    },
    signal?: AbortSignal
  ): Promise<AiToolExecutionResult>;
}

function combineTimeoutSignal(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

export function createPlatformAiToolBrokerClient(options: {
  platformApiInternalUrl: string;
  internalToken: string;
  fetchImpl?: typeof fetch;
}): AiToolBrokerAdapter {
  const baseUrl = options.platformApiInternalUrl.replace(/\/+$/, '');
  const fetchFn = options.fetchImpl ?? globalThis.fetch.bind(globalThis);

  const headers = {
    Authorization: `Bearer ${options.internalToken}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  return {
    async fetchCatalog(actorUserId, signal) {
      const emptyFallback: AiToolCatalogResponse = {
        actor: { userId: actorUserId, login: 'user', roles: [] },
        tools: [],
      };
      try {
        const res = await fetchFn(`${baseUrl}/api/v1/internal/ai-tools/catalog`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ actorUserId }),
          redirect: 'manual',
          signal: combineTimeoutSignal(signal, 10_000),
        });
        if (!res.ok) return emptyFallback;
        const raw = await res.json();
        const parsed = AiToolCatalogResponseSchema.safeParse(raw);
        return parsed.success ? parsed.data : emptyFallback;
      } catch {
        return emptyFallback;
      }
    },

    async executeTool(input, signal) {
      let res: Response;
      try {
        res = await fetchFn(`${baseUrl}/api/v1/internal/ai-tools/execute`, {
          method: 'POST',
          headers,
          body: JSON.stringify(input),
          redirect: 'manual',
          signal: combineTimeoutSignal(signal, 45_000),
        });
      } catch (error) {
        return {
          ok: false,
          summary: `调用跨应用工具网关失败：${error instanceof Error ? error.message.slice(0, 120) : '网络异常'}`,
          clientActions: [],
        };
      }
      const text = await res.text().catch(() => '');
      if (!res.ok) {
        return {
          ok: false,
          summary: `工具网关返回 HTTP ${res.status}`,
          clientActions: [],
        };
      }
      let json: unknown = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      const parsed = AiToolExecutionResultSchema.safeParse(json);
      return parsed.success
        ? parsed.data
        : { ok: false, summary: '工具网关响应格式异常', clientActions: [] };
    },
  };
}
