import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  AiToolExecutionRequestSchema,
  AiToolExecutionResultSchema,
  type AiActiveWorkspaceContext,
  type AiAudienceScope,
  type AiToolActor,
  type AiToolExecutionPhase,
  type AiToolExecutionResult,
  type AppAiToolDeclaration,
  type AppAiToolInputSchema,
  type AppAiToolParamProperty,
} from '@swhi/system-contracts';
import { hmacSha256Base64Url, timingSafeEqualString } from './crypto.js';
import { sendApiError } from './http.js';
import {
  verifyBearerServiceCaller,
  type ServiceCallerEntry,
} from './service-caller.js';

export interface BackendAiToolExecutionContext {
  readonly actor: AiToolActor;
  readonly input: Record<string, unknown>;
  readonly phase: AiToolExecutionPhase;
  readonly activeContext: AiActiveWorkspaceContext | null;
  readonly audienceScope: AiAudienceScope | null;
  readonly requestId: string;
  readonly signal: AbortSignal;
}

export type BackendAiToolHandler = (
  ctx: BackendAiToolExecutionContext
) => Promise<AiToolExecutionResult> | AiToolExecutionResult;

export interface RegisteredBackendAiTool {
  readonly declaration: AppAiToolDeclaration;
  readonly handler: BackendAiToolHandler;
}

export function defineBackendAiTool(
  declaration: AppAiToolDeclaration,
  handler: BackendAiToolHandler
): RegisteredBackendAiTool {
  return { declaration, handler };
}

function validateParamValue(
  key: string,
  prop: AppAiToolParamProperty,
  raw: unknown
): { ok: true; value: unknown } | { ok: false; error: string } {
  if (prop.type === 'string') {
    if (typeof raw !== 'string') {
      return { ok: false, error: `参数 ${key} 必须为字符串` };
    }
    const trimmed = raw.trim();
    if (prop.minLength !== undefined && trimmed.length < prop.minLength) {
      return { ok: false, error: `参数 ${key} 长度不能少于 ${prop.minLength}` };
    }
    if (prop.maxLength !== undefined && trimmed.length > prop.maxLength) {
      return { ok: false, error: `参数 ${key} 长度不能超过 ${prop.maxLength}` };
    }
    if (prop.enum && !prop.enum.includes(trimmed)) {
      return { ok: false, error: `参数 ${key} 必须为 [${prop.enum.join(', ')}] 之一` };
    }
    return { ok: true, value: trimmed };
  }

  if (prop.type === 'number' || prop.type === 'integer') {
    const num = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : NaN;
    if (!Number.isFinite(num)) {
      return { ok: false, error: `参数 ${key} 必须为有效数字` };
    }
    if (prop.type === 'integer' && !Number.isInteger(num)) {
      return { ok: false, error: `参数 ${key} 必须为整数` };
    }
    if (prop.minimum !== undefined && num < prop.minimum) {
      return { ok: false, error: `参数 ${key} 不能小于 ${prop.minimum}` };
    }
    if (prop.maximum !== undefined && num > prop.maximum) {
      return { ok: false, error: `参数 ${key} 不能大于 ${prop.maximum}` };
    }
    return { ok: true, value: num };
  }

  if (prop.type === 'boolean') {
    if (typeof raw === 'boolean') return { ok: true, value: raw };
    if (raw === 'true') return { ok: true, value: true };
    if (raw === 'false') return { ok: true, value: false };
    return { ok: false, error: `参数 ${key} 必须为布尔值` };
  }

  if (prop.type === 'string_array') {
    if (!Array.isArray(raw)) {
      return { ok: false, error: `参数 ${key} 必须为字符串数组` };
    }
    const maxItems = prop.maxItems ?? 100;
    if (raw.length > maxItems) {
      return { ok: false, error: `参数 ${key} 最多包含 ${maxItems} 项` };
    }
    const cleaned: string[] = [];
    for (const item of raw) {
      if (typeof item !== 'string') {
        return { ok: false, error: `参数 ${key} 中的元素必须为字符串` };
      }
      const val = item.trim();
      if (!val) continue;
      if (prop.enum && !prop.enum.includes(val)) {
        return { ok: false, error: `参数 ${key} 元素必须为 [${prop.enum.join(', ')}] 之一` };
      }
      cleaned.push(val);
    }
    return { ok: true, value: cleaned };
  }

  return { ok: false, error: `不支持的参数类型 ${String(prop.type)}` };
}

export function validateAiToolInput(
  schema: AppAiToolInputSchema,
  rawInput: Record<string, unknown>
): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
  const normalized: Record<string, unknown> = {};

  for (const [key, prop] of Object.entries(schema.properties)) {
    const raw = rawInput[key];
    if (raw === undefined || raw === null || raw === '') {
      if (prop.default !== undefined) {
        normalized[key] = prop.default;
        continue;
      }
      if (schema.required.includes(key)) {
        return { ok: false, error: `缺少必填参数 ${key}` };
      }
      continue;
    }
    const checked = validateParamValue(key, prop, raw);
    if (!checked.ok) return checked;
    normalized[key] = checked.value;
  }

  return { ok: true, value: normalized };
}

export interface RegisterAppAiToolRoutesOptions {
  readonly providerToken: string;
  readonly callers?: readonly ServiceCallerEntry[];
  readonly allowFallbackToken?: boolean;
  readonly allowedCallers?: readonly string[];
  readonly tools: readonly RegisteredBackendAiTool[];
  readonly endpointPath?: string;
}

function verifyAiToolProviderCaller(
  request: FastifyRequest,
  reply: FastifyReply,
  options: RegisterAppAiToolRoutesOptions
): boolean {
  const verified = verifyBearerServiceCaller(request, reply, {
    callers: options.callers ?? [],
    fallback: options.providerToken
      ? { callerId: 'platform', token: options.providerToken }
      : null,
    allowFallback: options.allowFallbackToken ?? (options.callers ?? []).length === 0,
    allowedCallers: options.allowedCallers,
    errorCode: 'UNAUTHORIZED_PROVIDER',
  });
  return verified !== null;
}

/**
 * Mounts the standardized SWHI Backend AI Tool execution endpoint
 * (`POST /api/v1/internal/ai-tools/execute`) on a business service Fastify app.
 *
 * All future business services register their AI tools solely through this helper,
 * requiring zero changes to `ai-api`, `platform-api`, `Spotlight`, or `Message`.
 */
export function registerAppAiToolRoutes(
  app: FastifyInstance,
  options: RegisterAppAiToolRoutesOptions
): void {
  const endpointPath = options.endpointPath ?? '/api/v1/internal/ai-tools/execute';
  const toolMap = new Map<string, RegisteredBackendAiTool>();
  for (const item of options.tools) {
    toolMap.set(item.declaration.id, item);
  }

  app.post(
    endpointPath,
    {
      schema: { hide: true } as Record<string, unknown>,
      preValidation: async (request, reply) => {
        if (!verifyAiToolProviderCaller(request, reply, options)) return reply;
      },
    },
    async (request, reply) => {
      const parsedReq = AiToolExecutionRequestSchema.safeParse(request.body);
      if (!parsedReq.success) {
        return sendApiError(
          reply,
          400,
          'VALIDATION_ERROR',
          parsedReq.error.issues[0]?.message ?? 'AI 工具调用请求格式错误',
          request.id
        );
      }

      const { toolId, phase, actor, input, activeContext, audienceScope } = parsedReq.data;
      const registered = toolMap.get(toolId);
      if (!registered) {
        return sendApiError(
          reply,
          404,
          'AI_TOOL_NOT_FOUND',
          `未在服务内找到已注册工具 ${toolId}`,
          request.id
        );
      }

      const { declaration, handler } = registered;
      if (declaration.kind === 'mutation' && phase === 'query') {
        return sendApiError(
          reply,
          400,
          'MUTATION_REQUIRES_PLAN_PHASE',
          `写操作工具 ${toolId} 必须先经过 plan 预览阶段再经用户确认 commit`,
          request.id
        );
      }
      if (declaration.kind !== 'mutation' && phase !== 'query') {
        return sendApiError(
          reply,
          400,
          'INVALID_TOOL_PHASE',
          `只读/界面动作工具 ${toolId} 仅支持 query 执行阶段`,
          request.id
        );
      }

      let effectiveInput = input;
      if (phase !== 'commit') {
        const validated = validateAiToolInput(declaration.inputSchema, input);
        if (!validated.ok) {
          return reply.code(200).send(
            AiToolExecutionResultSchema.parse({
              ok: false,
              summary: validated.error,
              clientActions: [],
            })
          );
        }
        effectiveInput = validated.value;
      }

      const controller = new AbortController();
      const onClose = () => {
        if (!reply.raw.writableEnded) controller.abort();
      };
      request.raw.once('close', onClose);

      try {
        const rawOutcome = await handler({
          actor,
          input: effectiveInput,
          phase,
          activeContext: activeContext ?? null,
          audienceScope: audienceScope ?? null,
          requestId: request.id,
          signal: controller.signal,
        });
        const validatedOutcome = AiToolExecutionResultSchema.parse(rawOutcome);
        return reply.code(200).send(validatedOutcome);
      } catch (error) {
        request.log.warn({ err: error, toolId, phase, actorUserId: actor.userId }, 'AI tool handler failed');
        const safeMessage =
          error instanceof Error && error.message.trim()
            ? error.message.trim().slice(0, 400)
            : '工具执行失败';
        return reply.code(200).send(
          AiToolExecutionResultSchema.parse({
            ok: false,
            summary: safeMessage,
            clientActions: [],
          })
        );
      } finally {
        request.raw.off('close', onClose);
      }
    }
  );
}

export interface SignedAiMutationPlanPayload {
  readonly v: 1;
  readonly jti: string;
  readonly actorUserId: string;
  readonly appId: string;
  readonly toolId: string;
  readonly title: string;
  readonly commitPayload: Record<string, unknown>;
  readonly exp: number;
}

const DEFAULT_PLAN_TTL_MS = 15 * 60 * 1000; // 15 minutes

/**
 * Signs a tamper-evident two-phase mutation confirmation token (`v1.<payloadB64Url>.<hmacB64Url>`).
 * Bound strictly to `actorUserId`, `appId`, `toolId`, and `commitPayload`.
 */
export function signAiMutationPlanToken(
  secret: string,
  input: {
    actorUserId: string;
    appId: string;
    toolId: string;
    title: string;
    commitPayload: Record<string, unknown>;
    ttlMs?: number;
  }
): { planToken: string; expiresAt: string } {
  const exp = Date.now() + (input.ttlMs ?? DEFAULT_PLAN_TTL_MS);
  const payload: SignedAiMutationPlanPayload = {
    v: 1,
    jti: randomUUID(),
    actorUserId: input.actorUserId,
    appId: input.appId,
    toolId: input.toolId,
    title: input.title.slice(0, 120),
    commitPayload: input.commitPayload,
    exp,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = hmacSha256Base64Url(secret, `swhi-ai-plan:v1:${encoded}`);
  return {
    planToken: `v1.${encoded}.${sig}`,
    expiresAt: new Date(exp).toISOString(),
  };
}

/**
 * Verifies a signed mutation confirmation token and enforces `actorUserId` ownership & TTL expiry.
 */
export function verifyAiMutationPlanToken(
  secret: string,
  token: string,
  expectedActorUserId: string,
  nowMs = Date.now()
):
  | { ok: true; payload: SignedAiMutationPlanPayload }
  | { ok: false; code: 'INVALID_PLAN_TOKEN' | 'PLAN_TOKEN_EXPIRED' | 'PLAN_ACTOR_MISMATCH'; message: string } {
  const parts = token.trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'v1' || !parts[1] || !parts[2]) {
    return { ok: false, code: 'INVALID_PLAN_TOKEN', message: '确认凭据格式无效' };
  }
  const [, encoded, providedSig] = parts;
  const expectedSig = hmacSha256Base64Url(secret, `swhi-ai-plan:v1:${encoded}`);
  if (!timingSafeEqualString(providedSig, expectedSig)) {
    return { ok: false, code: 'INVALID_PLAN_TOKEN', message: '确认凭据签名校验失败，请重新生成方案' };
  }
  let parsed: SignedAiMutationPlanPayload;
  try {
    parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SignedAiMutationPlanPayload;
  } catch {
    return { ok: false, code: 'INVALID_PLAN_TOKEN', message: '确认凭据载荷损坏' };
  }
  if (
    !parsed ||
    parsed.v !== 1 ||
    typeof parsed.jti !== 'string' ||
    parsed.jti.length < 8 ||
    typeof parsed.actorUserId !== 'string' ||
    typeof parsed.appId !== 'string' ||
    typeof parsed.toolId !== 'string' ||
    typeof parsed.exp !== 'number' ||
    !parsed.commitPayload ||
    typeof parsed.commitPayload !== 'object'
  ) {
    return { ok: false, code: 'INVALID_PLAN_TOKEN', message: '确认凭据内容不完整' };
  }
  if (parsed.actorUserId !== expectedActorUserId) {
    return { ok: false, code: 'PLAN_ACTOR_MISMATCH', message: '仅限发起该方案的本人账号确认执行' };
  }
  if (nowMs > parsed.exp) {
    return { ok: false, code: 'PLAN_TOKEN_EXPIRED', message: '该变更预览已超过 15 分钟有效期，请重新发起' };
  }
  return { ok: true, payload: parsed };
}
