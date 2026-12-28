import type {
  BasePlatformAuthClient,
  PlatformEventPublisher,
  QueryableDb,
  VerifiedBusinessSession,
} from '@swhi/service-kit';
import {
  AiDiscoverModelsRequestSchema,
  AiDiscoverModelsResponseSchema,
  AiModelSettingsResponseSchema,
  AiSaveModelSettingsSchema,
  ApiErrorEnvelopeSchema,
  type AiModelSettingsResponse,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { recordAiAudit } from '../audit/audit.js';
import { requireAiAdminSession, sendAiError } from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import { discoverProviderModels } from './discovery.js';
import { probeProviderModel } from './probes.js';
import {
  ModelKeyDecryptionError,
  readAiModelSettingsSummary,
  readDecryptedAiModelSettings,
  saveAiModelSettings,
  type ResolvedAiModelSettingsInput,
} from './settings.js';
import { ModelEndpointPolicyError, resolveModelBaseUrl } from './url-policy.js';

export interface ModelSettingsRouteDeps {
  db: QueryableDb;
  config: AiApiConfig;
  platformClient?: BasePlatformAuthClient;
  eventPublisher?: PlatformEventPublisher;
  fetchImpl?: typeof fetch;
}

export function registerAiModelSettingsRoutes(
  app: FastifyInstance,
  deps: ModelSettingsRouteDeps
): void {
  const { db, config, platformClient, eventPublisher, fetchImpl } = deps;
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  const requireAdmin = async (
    request: FastifyRequest & { aiSession?: VerifiedBusinessSession },
    reply: FastifyReply
  ) => {
    const session = await requireAiAdminSession(request, reply, db, config, platformClient);
    if (!session) return reply;
    request.aiSession = session;
  };

  typedApp.get(
    '/api/v1/ai/admin/model-settings',
    {
      schema: {
        tags: ['ModelSettings'],
        summary: 'Read configured global AI model provider settings',
        operationId: 'getAiModelSettings',
        security: [{ sessionCookie: [] }],
        response: {
          200: AiModelSettingsResponseSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireAdmin,
    },
    async (_request, reply) => {
      const settings = await readAiModelSettingsSummary(db, config);

      return reply.code(200).send({
        settings,
        customBaseUrlAllowed: true,
        allowedCustomOrigins: config.allowedModelOrigins,
      } satisfies AiModelSettingsResponse);
    }
  );

  typedApp.post(
    '/api/v1/ai/admin/model-settings/models',
    {
      schema: {
        tags: ['ModelSettings'],
        summary: 'Discover available models from a provider endpoint',
        operationId: 'discoverAiProviderModels',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: AiDiscoverModelsRequestSchema,
        response: {
          200: AiDiscoverModelsResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          422: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireAdmin,
    },
    async (request, reply) => {
      const data = request.body;
      let baseUrl: string;
      try {
        baseUrl = resolveModelBaseUrl(data.provider, data.baseUrl, config.allowedModelOrigins);
      } catch (error) {
        if (error instanceof ModelEndpointPolicyError) {
          return sendAiError(reply, error.statusCode, error.code, error.message, request.id);
        }
        throw error;
      }

      let apiKey = data.apiKey;
      if (!apiKey && data.useSavedKey) {
        try {
          const stored = await readDecryptedAiModelSettings(db, config);
          if (data.target === 'visual') {
            if (
              stored?.visualConnection &&
              stored.visualConnection.provider === data.provider &&
              stored.visualConnection.baseUrl === baseUrl
            ) {
              apiKey = stored.visualConnection.apiKey;
            } else if (stored && stored.provider === data.provider && stored.baseUrl === baseUrl) {
              apiKey = stored.apiKey;
            }
          } else if (stored && stored.provider === data.provider && stored.baseUrl === baseUrl) {
            apiKey = stored.apiKey;
          }
        } catch (error) {
          if (error instanceof ModelKeyDecryptionError) {
            return sendAiError(reply, 400, error.code, error.message, request.id);
          }
          throw error;
        }
      }

      if (!apiKey) {
        return sendAiError(
          reply,
          400,
          'API_KEY_REQUIRED',
          '该服务商尚无已保存密钥，请先输入 API Key 后拉取模型列表',
          request.id
        );
      }

      const discovered = await discoverProviderModels({
        provider: data.provider,
        baseUrl,
        apiKey,
        allowedOrigins: config.allowedModelOrigins,
        fetchImpl,
      });
      if (discovered.error) {
        return sendAiError(
          reply,
          discovered.error.statusCode,
          discovered.error.code,
          discovered.error.message,
          request.id
        );
      }
      return reply.code(200).send(discovered.response!);
    }
  );

  typedApp.post(
    '/api/v1/ai/admin/model-settings',
    {
      schema: {
        tags: ['ModelSettings'],
        summary: 'Probe and persist encrypted global AI model provider settings',
        operationId: 'saveAiModelSettings',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: AiSaveModelSettingsSchema,
        response: {
          200: AiModelSettingsResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          422: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireAdmin,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const data = request.body;

      let baseUrl: string;
      let visualBaseUrl: string | null = null;
      try {
        baseUrl = resolveModelBaseUrl(data.provider, data.baseUrl, config.allowedModelOrigins);
        if (data.visualConnection) {
          visualBaseUrl = resolveModelBaseUrl(
            data.visualConnection.provider,
            data.visualConnection.baseUrl,
            config.allowedModelOrigins
          );
        }
      } catch (error) {
        if (error instanceof ModelEndpointPolicyError) {
          return sendAiError(reply, error.statusCode, error.code, error.message, request.id);
        }
        throw error;
      }

      let existing = null;
      if (!data.apiKey || (data.visualConnection && !data.visualConnection.apiKey)) {
        try {
          existing = await readDecryptedAiModelSettings(db, config);
        } catch (error) {
          if (error instanceof ModelKeyDecryptionError) {
            return sendAiError(reply, 400, error.code, error.message, request.id);
          }
          throw error;
        }
      }

      const primaryApiKey =
        data.apiKey ??
        (existing && existing.provider === data.provider && existing.baseUrl === baseUrl
          ? existing.apiKey
          : undefined);
      if (!primaryApiKey) {
        return sendAiError(
          reply,
          400,
          'API_KEY_REQUIRED',
          '首次配置或切换模型服务商时必须填写主模型 API Key',
          request.id
        );
      }

      let resolvedVisual: ResolvedAiModelSettingsInput['visualConnection'] = null;
      if (data.visualConnection && visualBaseUrl) {
        const visualKey =
          data.visualConnection.apiKey ??
          (existing?.visualConnection &&
          existing.visualConnection.provider === data.visualConnection.provider &&
          existing.visualConnection.baseUrl === visualBaseUrl
            ? existing.visualConnection.apiKey
            : existing &&
                existing.provider === data.visualConnection.provider &&
                existing.baseUrl === visualBaseUrl
              ? existing.apiKey
              : undefined);
        if (!visualKey) {
          return sendAiError(
            reply,
            400,
            'VISUAL_API_KEY_REQUIRED',
            '首次开启或切换独立视觉服务商时必须填写视觉服务商 API Key',
            request.id
          );
        }
        resolvedVisual = {
          provider: data.visualConnection.provider,
          baseUrl: visualBaseUrl,
          apiKey: visualKey,
        };
      }

      const reasoningModel = data.reasoningModel?.trim() || null;
      const visualTarget = resolvedVisual ?? {
        provider: data.provider,
        baseUrl,
        apiKey: primaryApiKey,
      };

      const probes: Array<Promise<string | null>> = [
        probeProviderModel({
          provider: data.provider,
          baseUrl,
          apiKey: primaryApiKey,
          model: data.model,
          vision: false,
          label: '主对话/开发模型',
          allowedOrigins: config.allowedModelOrigins,
          fetchImpl,
        }),
        probeProviderModel({
          provider: visualTarget.provider,
          baseUrl: visualTarget.baseUrl,
          apiKey: visualTarget.apiKey,
          model: data.visualModel,
          vision: true,
          label: '多模态视觉模型',
          allowedOrigins: config.allowedModelOrigins,
          hasSeparateVisualConnection: Boolean(resolvedVisual),
          fetchImpl,
        }),
      ];
      if (reasoningModel && reasoningModel !== data.model) {
        probes.push(
          probeProviderModel({
            provider: data.provider,
            baseUrl,
            apiKey: primaryApiKey,
            model: reasoningModel,
            vision: false,
            label: '深度推理模型',
            allowedOrigins: config.allowedModelOrigins,
            fetchImpl,
          })
        );
      }

      const errors = (await Promise.all(probes)).filter((e): e is string => Boolean(e));
      if (errors.length > 0) {
        await recordAiAudit(db, {
          actorUserId: session.user.id,
          actorLogin: session.user.login,
          action: 'ai.model_settings.probe_failed',
          targetType: 'model_settings',
          targetId: data.provider,
          outcome: 'failed',
          requestId: request.id,
          metadata: { provider: data.provider, model: data.model, visualModel: data.visualModel },
        });
        return sendAiError(reply, 422, 'MODEL_PROBE_FAILED', errors.join('；'), request.id);
      }

      const saved = await saveAiModelSettings(db, config.modelSettingsSecret, {
        provider: data.provider,
        baseUrl,
        model: data.model,
        visualModel: data.visualModel,
        reasoningModel,
        apiKey: primaryApiKey,
        visualConnection: resolvedVisual,
      });

      await recordAiAudit(db, {
        actorUserId: session.user.id,
        actorLogin: session.user.login,
        action: 'ai.model_settings.update',
        targetType: 'model_settings',
        targetId: data.provider,
        outcome: 'success',
        requestId: request.id,
        metadata: {
          provider: data.provider,
          model: data.model,
          visualModel: data.visualModel,
          reasoningModel,
          separateVisualProvider: resolvedVisual?.provider ?? null,
        },
      });

      eventPublisher?.publishFireAndForget({
        topic: 'ai.models.changed',
        scope: { kind: 'broadcast' },
      });

      return reply.code(200).send({
        settings: saved,
        customBaseUrlAllowed: true,
        allowedCustomOrigins: config.allowedModelOrigins,
      } satisfies AiModelSettingsResponse);
    }
  );
}
