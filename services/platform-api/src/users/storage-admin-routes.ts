import { StorageAdminOverviewSchema, type StorageAdminOverview } from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { PlatformApiConfig } from '../config/env.js';
import { requireAdminSession } from '../middleware/session.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';

function buildUnavailableStorageOverview(message: string): StorageAdminOverview {
  return {
    serviceAvailable: false,
    managedBackend: 'posix',
    s3EndpointHost: null,
    s3Bucket: null,
    maxUploadBytes: 5 * 1024 * 1024 * 1024,
    totalActiveFiles: 0,
    totalManagedBytes: 0,
    trashedFiles: 0,
    projectSpaceCount: 0,
    retentionCounts: {
      standard: 0,
      pendingSubmission: 0,
      pinnedSubmission: 0,
      archived: 0,
    },
    activeResourceLinks: 0,
    activeEditLocks: 0,
    locations: [],
    checkedAt: new Date().toISOString(),
    errorMessage: message,
  };
}

export function registerStorageAdminRoutes(
  app: FastifyInstance,
  config: PlatformApiConfig
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/api/v1/admin/storage/overview',
    {
      schema: {
        tags: ['Admin'],
        summary:
          'Inspect unified Files storage backend mode, location capacity/health, project spaces, and version retention metrics (platform_admin only)',
        operationId: 'getAdminStorageOverview',
        security: [{ sessionCookie: [] }],
        response: {
          200: StorageAdminOverviewSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireAdminSession(request, reply, config, false)) return reply;
      },
    },
    async (_request, reply) => {
      if (!config.fileApiInternalUrl || !config.fileApiProviderToken) {
        return reply
          .code(200)
          .send(buildUnavailableStorageOverview('统一文件服务（file-api）内部提供者端点尚未启用或未配置。'));
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5_000);
      try {
        const res = await fetch(`${config.fileApiInternalUrl}/api/v1/internal/storage/overview`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${config.fileApiProviderToken}`,
            Accept: 'application/json',
          },
          signal: controller.signal,
        });
        if (!res.ok) {
          return reply
            .code(200)
            .send(buildUnavailableStorageOverview(`文件存储服务返回状态异常（HTTP ${res.status}）`));
        }
        const raw: unknown = await res.json();
        const parsed = StorageAdminOverviewSchema.safeParse(raw);
        if (!parsed.success) {
          return reply
            .code(200)
            .send(buildUnavailableStorageOverview('文件存储服务返回的数据结构与平台契约不匹配'));
        }
        return reply.code(200).send(parsed.data);
      } catch {
        return reply
          .code(200)
          .send(buildUnavailableStorageOverview('无法连接统一文件服务（file-api），请检查容器运行状态'));
      } finally {
        clearTimeout(timer);
      }
    }
  );
}
