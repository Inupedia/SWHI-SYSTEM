import {
  INTERNAL_ACTOR_ASSERTION_HEADER,
  INTERNAL_BUSINESS_SESSION_HEADER,
  type AiActorProofHeaders,
} from '@swhi/service-kit';
import {
  AiMutationCommitResponseSchema,
  AiMutationPlanStatusResponseSchema,
  AiToolCatalogResponseSchema,
  AiToolExecutionResultSchema,
  type AiActiveWorkspaceContext,
  type AiAudienceScope,
  type AiMutationCommitResponse,
  type AiMutationPlanStatusResponse,
  type AiToolCatalogResponse,
  type AiToolExecutionPhase,
  type AiToolExecutionResult,
} from '@swhi/system-contracts';

export interface AiToolBrokerError {
  statusCode: number;
  code: string;
  message: string;
}

export type AiToolCatalogResult = AiToolCatalogResponse & {
  brokerError?: AiToolBrokerError;
};

export function isBrokerAuthOrLockError(
  err?: AiToolBrokerError | null
): err is AiToolBrokerError & { statusCode: 401 | 403 | 423 } {
  return Boolean(
    err && (err.statusCode === 401 || err.statusCode === 403 || err.statusCode === 423)
  );
}

export interface AiToolBrokerAdapter {
  fetchCatalog(
    actorUserId: string,
    signal?: AbortSignal,
    options?: { includeAllDeclared?: boolean; actorProof?: AiActorProofHeaders }
  ): Promise<AiToolCatalogResult>;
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
  verifyPlanStatus?(
    input: { actorUserId: string; planToken: string; actorProof?: AiActorProofHeaders },
    signal?: AbortSignal
  ): Promise<
    | { ok: true; data: AiMutationPlanStatusResponse }
    | { ok: false; statusCode: number; code: string; message: string }
  >;
}

function combineTimeoutSignal(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

function extractApiError(
  status: number,
  text: string,
  fallbackCode: string,
  fallbackMessage: string
): AiToolBrokerError {
  let errObj: { code?: unknown; message?: unknown } = {};
  try {
    const parsed = text ? (JSON.parse(text) as { error?: { code?: unknown; message?: unknown } }) : null;
    if (parsed && typeof parsed === 'object' && parsed.error && typeof parsed.error === 'object') {
      errObj = parsed.error;
    }
  } catch {
    errObj = {};
  }
  return {
    statusCode: status >= 400 && status < 600 ? status : 502,
    code: typeof errObj.code === 'string' && errObj.code ? errObj.code : fallbackCode,
    message:
      typeof errObj.message === 'string' && errObj.message
        ? errObj.message.slice(0, 300)
        : fallbackMessage,
  };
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
      let res: Response;
      try {
        res = await fetchFn(`${baseUrl}/api/v1/internal/ai-tools/catalog`, {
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
      } catch (error) {
        return {
          ...emptyFallback,
          brokerError: {
            statusCode: 503,
            code: 'PLATFORM_BROKER_UNAVAILABLE',
            message:
              error instanceof Error
                ? `平台 AI 工具网关暂不可达：${error.message.slice(0, 120)}`
                : '平台 AI 工具网关暂不可达',
          },
        };
      }
      const text = await res.text().catch(() => '');
      if (!res.ok) {
        return {
          ...emptyFallback,
          brokerError: extractApiError(
            res.status,
            text,
            'BROKER_CATALOG_FAILED',
            `工具目录网关返回 HTTP ${res.status}`
          ),
        };
      }
      try {
        const raw = text ? (JSON.parse(text) as unknown) : null;
        const parsed = AiToolCatalogResponseSchema.safeParse(raw);
        return parsed.success
          ? parsed.data
          : {
              ...emptyFallback,
              brokerError: {
                statusCode: 502,
                code: 'BROKER_INVALID_PAYLOAD',
                message: '工具目录网关响应格式异常',
              },
            };
      } catch {
        return {
          ...emptyFallback,
          brokerError: {
            statusCode: 502,
            code: 'BROKER_INVALID_PAYLOAD',
            message: '工具目录网关响应解析失败',
          },
        };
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
        const err = extractApiError(
          res.status,
          text,
          'TOOL_EXECUTE_FAILED',
          `工具网关返回 HTTP ${res.status}`
        );
        return {
          ok: false,
          summary: `${err.code}: ${err.message}`,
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
      if (!res.ok) {
        const err = extractApiError(res.status, text, 'COMMIT_FAILED', '变更方案确认执行失败');
        return { ok: false, ...err };
      }
      let json: unknown = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      const parsed = AiMutationCommitResponseSchema.safeParse(json);
      if (!parsed.success) {
        return {
          ok: false,
          statusCode: 502,
          code: 'INVALID_BROKER_RESPONSE',
          message: '工具网关确认回执格式异常',
        };
      }
      return { ok: true, data: parsed.data };
    },

    async verifyPlanStatus(input, signal) {
      let res: Response;
      try {
        res = await fetchFn(`${baseUrl}/api/v1/internal/ai-tools/plans/verify`, {
          method: 'POST',
          headers: buildHeaders(input.actorProof),
          body: JSON.stringify({ actorUserId: input.actorUserId, planToken: input.planToken }),
          redirect: 'manual',
          signal: combineTimeoutSignal(signal, 10_000),
        });
      } catch {
        return {
          ok: false,
          statusCode: 503,
          code: 'PLATFORM_BROKER_UNAVAILABLE',
          message: '平台变更方案状态核验服务暂不可达',
        };
      }
      const text = await res.text().catch(() => '');
      if (!res.ok) {
        const err = extractApiError(res.status, text, 'PLAN_VERIFY_FAILED', '无法核验变更方案执行状态');
        return { ok: false, ...err };
      }
      let json: unknown = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      const parsed = AiMutationPlanStatusResponseSchema.safeParse(json);
      if (!parsed.success) {
        return {
          ok: false,
          statusCode: 502,
          code: 'INVALID_BROKER_RESPONSE',
          message: '平台变更方案状态响应格式异常',
        };
      }
      return { ok: true, data: parsed.data };
    },
  };
}
