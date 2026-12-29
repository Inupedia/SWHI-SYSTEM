import {
  INTERNAL_ACTOR_ASSERTION_HEADER,
  INTERNAL_BUSINESS_SESSION_HEADER,
  type AiActorProofHeaders,
} from '@swhi/service-kit';
import {
  AiMutationCommitResponseSchema,
  AiToolCatalogResponseSchema,
  AiToolExecutionResultSchema,
  type AiActiveWorkspaceContext,
  type AiAudienceScope,
  type AiMutationCommitResponse,
  type AiToolCatalogResponse,
  type AiToolExecutionPhase,
  type AiToolExecutionResult,
} from '@swhi/system-contracts';

export interface AiToolBrokerAdapter {
  fetchCatalog(
    actorUserId: string,
    signal?: AbortSignal,
    options?: { includeAllDeclared?: boolean; actorProof?: AiActorProofHeaders }
  ): Promise<AiToolCatalogResponse>;
  executeTool(
    input: {
      actorUserId: string;
      toolId: string;
      phase: AiToolExecutionPhase;
      input: Record<string, unknown>;
      activeContext: AiActiveWorkspaceContext | null;
      audienceScope?: AiAudienceScope | null;
      actorProof?: AiActorProofHeaders;
    },
    signal?: AbortSignal
  ): Promise<AiToolExecutionResult>;
  commitPlan?(
    input: { actorUserId: string; planToken: string; actorProof?: AiActorProofHeaders },
    signal?: AbortSignal
  ): Promise<
    | { ok: true; data: AiMutationCommitResponse }
    | { ok: false; statusCode: number; code: string; message: string }
  >;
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

  const buildHeaders = (actorProof?: AiActorProofHeaders): Record<string, string> => ({
    Authorization: `Bearer ${options.internalToken}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(actorProof?.actorAssertion
      ? { [INTERNAL_ACTOR_ASSERTION_HEADER]: actorProof.actorAssertion }
      : {}),
    ...(actorProof?.platformBusinessSessionId
      ? { [INTERNAL_BUSINESS_SESSION_HEADER]: actorProof.platformBusinessSessionId }
      : {}),
  });

  return {
    async fetchCatalog(actorUserId, signal, fetchOpts) {
      const emptyFallback: AiToolCatalogResponse = {
        actor: { userId: actorUserId, login: 'user', roles: [] },
        tools: [],
      };
      try {
        const res = await fetchFn(`${baseUrl}/api/v1/internal/ai-tools/catalog`, {
          method: 'POST',
          headers: buildHeaders(fetchOpts?.actorProof),
          body: JSON.stringify(
            fetchOpts?.includeAllDeclared
              ? { actorUserId, includeAllDeclared: true }
              : { actorUserId }
          ),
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
      const payload = {
        actorUserId: input.actorUserId,
        toolId: input.toolId,
        phase: input.phase,
        input: input.input,
        activeContext: input.activeContext,
        ...(input.audienceScope ? { audienceScope: input.audienceScope } : {}),
      };
      let res: Response;
      try {
        res = await fetchFn(`${baseUrl}/api/v1/internal/ai-tools/execute`, {
          method: 'POST',
          headers: buildHeaders(input.actorProof),
          body: JSON.stringify(payload),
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

    async commitPlan(input, signal) {
      let res: Response;
      try {
        res = await fetchFn(`${baseUrl}/api/v1/internal/ai-tools/commit`, {
          method: 'POST',
          headers: buildHeaders(input.actorProof),
          body: JSON.stringify({ actorUserId: input.actorUserId, planToken: input.planToken }),
          redirect: 'manual',
          signal: combineTimeoutSignal(signal, 30_000),
        });
      } catch {
        return {
          ok: false,
          statusCode: 503,
          code: 'PLATFORM_BROKER_UNAVAILABLE',
          message: '平台 AI 工具执行网关暂不可达，请稍后重试',
        };
      }
      const text = await res.text().catch(() => '');
      let json: unknown = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      if (!res.ok) {
        const errObj =
          typeof json === 'object' && json !== null
            ? ((json as { error?: { code?: string; message?: string } }).error ?? {})
            : {};
        return {
          ok: false,
          statusCode: res.status >= 400 && res.status < 600 ? res.status : 502,
          code: typeof errObj.code === 'string' ? errObj.code : 'COMMIT_FAILED',
          message: typeof errObj.message === 'string' ? errObj.message : '变更方案确认执行失败',
        };
      }
      const parsed = AiMutationCommitResponseSchema.safeParse(json);
      if (!parsed.success) {
        return {
          ok: false,
          statusCode: 502,
          code: 'INVALID_BROKER_RESPONSE',
          message: '平台网关返回的确认执行结果无效',
        };
      }
      return { ok: true, data: parsed.data };
    },
  };
}
