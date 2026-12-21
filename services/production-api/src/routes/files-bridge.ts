import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import {
  CommitBusinessFileLinksInputSchema,
  FileRefSchema,
  FilesPickPurposeSchema,
  ProjectFileCategorySchema,
  ProjectFileSpaceStatusSchema,
  type FileAttachmentItem,
  type FileBusinessLinkSummary,
  type FileRef,
  type FileVersionSummary,
  type ProjectFileSpace,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { requireBusinessSession, sendError } from '../auth/session.js';
import type { FileApiInternalConfig, ProductionApiConfig } from '../config/env.js';
import type { UpstreamTokenCache } from '../ext/token-cache.js';
import {
  AttachmentLinkCommitError,
  commitBusinessAttachmentLinks,
} from '../files-bridge/commit-links.js';
import {
  callFileApiJson,
  ensureEnterpriseOssBinding,
  importEnterpriseOssIntoFiles,
  resolveUnboundLegacyOssItems,
  type EnterpriseBindingRow,
} from '../files-bridge/oss-sync.js';

const UploadQuerySchema = z.object({
  projectId: z.string().trim().min(1).max(128).optional(),
  projectName: z.string().trim().min(1).max(240).optional(),
  projectCode: z.string().trim().max(128).optional(),
  category: ProjectFileCategorySchema.optional(),
  purpose: FilesPickPurposeSchema.default('reference'),
  syncEnterpriseOss: z.enum(['0', '1']).optional(),
  fileName: z.string().trim().max(255).optional(),
});

const ResolveBodySchema = z.object({
  refs: z.array(FileRefSchema).max(50).optional(),
  ossIds: z.array(z.string().trim().min(1).max(128)).max(50).optional(),
});

function requireFileServiceConfigured(
  config: ProductionApiConfig,
  reply: FastifyReply,
  requestId: string
): FileApiInternalConfig | null {
  if (!config.fileApi) {
    sendError(reply, 503, 'FILE_SERVICE_NOT_CONFIGURED', '统一文件中心内部桥接未配置（缺少 FILE_API_PROVIDER_TOKEN）', requestId);
    return null;
  }
  return config.fileApi;
}

export async function registerFilesBridgeRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: ProductionApiConfig,
  platformClient: PlatformAuthClient,
  tokenCache: UpstreamTokenCache
): Promise<void> {
  const authSession = (request: FastifyRequest, reply: FastifyReply) =>
    requireBusinessSession(request, reply, pool, config, platformClient, {
      onSessionInvalidated: (sid) => tokenCache.deleteBySession(sid),
    });

  await app.register(async (uploadPlugin) => {
    uploadPlugin.addContentTypeParser('multipart/form-data', (_req, payload, done) => {
      done(null, payload);
    });

    uploadPlugin.withTypeProvider<ZodTypeProvider>().post(
      '/api/v1/files-bridge/upload',
      { schema: { hide: true, querystring: UploadQuerySchema } },
      async (request, reply) => {
        const session = await authSession(request, reply);
        if (!session) return;
        const fileApi = requireFileServiceConfigured(config, reply, request.id);
        if (!fileApi) return;

        const contentType = request.headers['content-type'];
        if (!contentType || !contentType.toLowerCase().startsWith('multipart/form-data')) {
          return sendError(reply, 400, 'VALIDATION_ERROR', 'multipart/form-data payload is required', request.id);
        }
        if (!(request.body instanceof Readable)) {
          return sendError(reply, 400, 'VALIDATION_ERROR', 'Readable upload stream is required', request.id);
        }

        const qs = new URLSearchParams({ actorUserId: session.user.id, actorLogin: session.user.login });
        const q = request.query;
        if (q.projectId) qs.set('projectId', q.projectId);
        if (q.projectName) qs.set('projectName', q.projectName);
        if (q.projectCode) qs.set('projectCode', q.projectCode);
        if (q.category) qs.set('category', q.category);
        if (q.purpose) qs.set('purpose', q.purpose);
        if (q.fileName) qs.set('fileName', q.fileName);

        const fetchInit: RequestInit & { duplex: 'half' } = {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${fileApi.providerToken}`,
            'Content-Type': contentType,
            ...(typeof request.headers['content-length'] === 'string'
              ? { 'Content-Length': request.headers['content-length'] }
              : {}),
          },
          body: Readable.toWeb(request.body) as unknown as RequestInit['body'],
          duplex: 'half',
        };

        const upRes = await fetch(`${fileApi.internalUrl}/api/v1/internal/files/upload?${qs.toString()}`, fetchInit);
        const text = await upRes.text();
        let parsed: unknown = null;
        try {
          parsed = text ? JSON.parse(text) : null;
        } catch {
          parsed = null;
        }
        if (!upRes.ok) {
          const errObj =
            parsed && typeof parsed === 'object' && 'error' in parsed && parsed.error && typeof parsed.error === 'object'
              ? (parsed.error as Record<string, unknown>)
              : null;
          return sendError(
            reply,
            upRes.status,
            typeof errObj?.code === 'string' ? errObj.code : 'UPLOAD_FAILED',
            typeof errObj?.message === 'string' ? errObj.message : '上传文件至统一文件中心失败',
            request.id
          );
        }

        const data = parsed as { item: FileAttachmentItem; projectSpace?: ProjectFileSpace };
        let item: FileAttachmentItem = {
          ...data.item,
          ...(data.item.ref
            ? {
                downloadUrl: `/api/v1/files-bridge/files/${encodeURIComponent(data.item.ref.resourceId)}/content?download=1${data.item.versionId ? `&versionId=${encodeURIComponent(data.item.versionId)}` : ''}`,
              }
            : {}),
        };

        if (q.syncEnterpriseOss === '1' && item.ref && item.versionId) {
          const binding = await ensureEnterpriseOssBinding({
            pool,
            config,
            fileApi,
            session,
            platformClient,
            tokenCache,
            resourceId: item.ref.resourceId,
            versionId: item.versionId,
            fileName: item.name,
            sizeBytes: item.sizeBytes,
            knownOssId: item.ossId,
            requestId: request.id,
          });
          item = { ...item, ossId: binding.ossId, syncStatus: binding.syncStatus };
        }

        return reply.code(201).send({
          item,
          ...(data.projectSpace ? { projectSpace: data.projectSpace } : {}),
        });
      }
    );
  });

  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/files-bridge/resolve',
    { schema: { hide: true, body: ResolveBodySchema } },
    async (request, reply) => {
      const session = await authSession(request, reply);
      if (!session) return;

      const inputRefs = request.body.refs ?? [];
      const inputOssIds = [...new Set((request.body.ossIds ?? []).map((s) => s.trim()).filter(Boolean))];
      const items: FileAttachmentItem[] = [];

      const boundByOssId = new Map<string, EnterpriseBindingRow>();
      if (inputOssIds.length > 0) {
        const res = await pool.query<EnterpriseBindingRow>(
          `SELECT * FROM pm_enterprise_file_bindings WHERE enterprise_oss_id = ANY($1::text[])`,
          [inputOssIds]
        );
        for (const row of res.rows) {
          if (!boundByOssId.has(row.enterprise_oss_id)) boundByOssId.set(row.enterprise_oss_id, row);
        }
      }

      const refsToResolve: Array<{ ref: FileRef; ossId?: string; syncStatus?: EnterpriseBindingRow['sync_status'] }> =
        inputRefs.map((ref) => ({ ref }));
      const unboundOssIds: string[] = [];
      for (const ossId of inputOssIds) {
        const bound = boundByOssId.get(ossId);
        if (bound && config.fileApi) {
          refsToResolve.push({
            ref: { v: 1, resourceId: bound.resource_id, revision: { mode: 'pinned', versionId: bound.version_id } },
            ossId,
            syncStatus: bound.sync_status,
          });
        } else unboundOssIds.push(ossId);
      }

      if (refsToResolve.length > 0 && config.fileApi) {
        const batch = await callFileApiJson<{ items: FileAttachmentItem[] }>(config.fileApi, '/api/v1/internal/references/resolve-batch', {
          method: 'POST',
          body: { actorUserId: session.user.id, actorLogin: session.user.login, actorRoles: session.user.roles, refs: refsToResolve.map((e) => e.ref) },
        });
        if (batch.ok) {
          const reverseRes = await pool.query<EnterpriseBindingRow>(
            `SELECT * FROM pm_enterprise_file_bindings WHERE resource_id = ANY($1::uuid[])`,
            [refsToResolve.map((e) => e.ref.resourceId)]
          );
          const byResVer = new Map(reverseRes.rows.map((r) => [`${r.resource_id}:${r.version_id}`, r]));
          batch.data.items.forEach((resolvedItem, idx) => {
            const origin = refsToResolve[idx]!;
            const matched = origin.ossId
              ? { enterprise_oss_id: origin.ossId, sync_status: origin.syncStatus ?? 'synced' }
              : resolvedItem.versionId ? byResVer.get(`${origin.ref.resourceId}:${resolvedItem.versionId}`) : undefined;
            const dlVersionQs = origin.ref.revision.mode === 'pinned' ? `&versionId=${encodeURIComponent(origin.ref.revision.versionId)}` : '';
            items.push({
              ...resolvedItem,
              ...(matched ? { ossId: matched.enterprise_oss_id, syncStatus: matched.sync_status } : {}),
              downloadUrl: `/api/v1/files-bridge/files/${encodeURIComponent(origin.ref.resourceId)}/content?download=1${dlVersionQs}`,
            });
          });
        }
      }

      if (unboundOssIds.length > 0) {
        items.push(...(await resolveUnboundLegacyOssItems({ config, session, platformClient, tokenCache, ossIds: unboundOssIds, requestId: request.id })));
      }

      return reply.code(200).send({ items });
    }
  );

  typedApp.get(
    '/api/v1/files-bridge/project-spaces/:projectId',
    {
      schema: {
        hide: true,
        params: z.object({ projectId: z.string().trim().min(1).max(128) }),
        querystring: z.object({ category: ProjectFileCategorySchema.optional() }),
      },
    },
    async (request, reply) => {
      const session = await authSession(request, reply);
      if (!session) return;
      const fileApi = requireFileServiceConfigured(config, reply, request.id);
      if (!fileApi) return;
      const qs = new URLSearchParams({
        actorUserId: session.user.id,
        actorLogin: session.user.login,
        ...(request.query.category ? { category: request.query.category } : {}),
      });
      const res = await callFileApiJson<ProjectFileSpace>(
        fileApi,
        `/api/v1/internal/project-spaces/${encodeURIComponent(request.params.projectId)}?${qs.toString()}`,
        { method: 'GET' }
      );
      if (!res.ok) return sendError(reply, res.status, res.code, res.message, request.id);
      return reply.code(200).send(res.data);
    }
  );

  typedApp.post(
    '/api/v1/files-bridge/project-spaces/ensure',
    {
      schema: {
        hide: true,
        body: z.object({
          projectId: z.string().trim().min(1).max(128),
          projectName: z.string().trim().min(1).max(240),
          projectCode: z.string().trim().max(128).optional(),
          status: ProjectFileSpaceStatusSchema.optional(),
          memberUserIds: z.array(z.string().uuid()).max(200).optional(),
          isolateMembers: z.boolean().optional(),
          category: ProjectFileCategorySchema.optional(),
        }),
      },
    },
    async (request, reply) => {
      const session = await authSession(request, reply);
      if (!session) return;
      const fileApi = requireFileServiceConfigured(config, reply, request.id);
      if (!fileApi) return;
      const res = await callFileApiJson<ProjectFileSpace>(fileApi, '/api/v1/internal/project-spaces/ensure', {
        method: 'POST',
        body: {
          ...request.body,
          actorUserId: session.user.id,
          actorLogin: session.user.login,
          actorRoles: session.user.roles,
        },
      });
      if (!res.ok) return sendError(reply, res.status, res.code, res.message, request.id);
      return reply.code(200).send(res.data);
    }
  );

  typedApp.get(
    '/api/v1/files-bridge/files/:id/content',
    {
      schema: {
        hide: true,
        params: z.object({ id: z.string().uuid() }),
        querystring: z.object({ versionId: z.string().uuid().optional(), download: z.enum(['0', '1']).optional() }),
      },
    },
    async (request, reply) => {
      const session = await authSession(request, reply);
      if (!session) return;
      const fileApi = requireFileServiceConfigured(config, reply, request.id);
      if (!fileApi) return;
      const qs = new URLSearchParams({
        actorUserId: session.user.id,
        actorLogin: session.user.login,
        ...(request.query.versionId ? { versionId: request.query.versionId } : {}),
        ...(request.query.download ? { download: request.query.download } : {}),
      });
      const res = await fetch(
        `${fileApi.internalUrl}/api/v1/internal/files/${encodeURIComponent(request.params.id)}/content?${qs.toString()}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${fileApi.providerToken}`,
            'x-swhi-actor-roles': JSON.stringify(session.user.roles),
            ...(typeof request.headers.range === 'string' ? { Range: request.headers.range } : {}),
          },
        }
      );
      if (!res.ok) return sendError(reply, res.status, 'FILE_CONTENT_UNAVAILABLE', '无法读取目标文件内容', request.id);
      for (const h of ['content-type', 'content-length', 'content-disposition', 'content-range', 'accept-ranges', 'etag']) {
        const v = res.headers.get(h);
        if (v) reply.header(h, v);
      }
      if (!res.body) return reply.code(res.status).send();
      return reply.code(res.status).send(Readable.fromWeb(res.body as unknown as WebReadableStream));
    }
  );

  typedApp.get(
    '/api/v1/files-bridge/files/:id/versions',
    { schema: { hide: true, params: z.object({ id: z.string().uuid() }) } },
    async (request, reply) => {
      const session = await authSession(request, reply);
      if (!session) return;
      const fileApi = requireFileServiceConfigured(config, reply, request.id);
      if (!fileApi) return;
      const qs = new URLSearchParams({ actorUserId: session.user.id, actorLogin: session.user.login });
      const res = await callFileApiJson<{ versions: FileVersionSummary[] }>(
        fileApi,
        `/api/v1/internal/files/${encodeURIComponent(request.params.id)}/versions?${qs.toString()}`,
        { method: 'GET' }
      );
      if (!res.ok) return sendError(reply, res.status, res.code, res.message, request.id);
      return reply.code(200).send(res.data);
    }
  );

  typedApp.get(
    '/api/v1/files-bridge/files/:id/links',
    {
      schema: {
        hide: true,
        params: z.object({ id: z.string().uuid() }),
        querystring: z.object({ projectId: z.string().trim().max(128).optional() }),
      },
    },
    async (request, reply) => {
      const session = await authSession(request, reply);
      if (!session) return;
      const fileApi = requireFileServiceConfigured(config, reply, request.id);
      if (!fileApi) return;
      const qs = new URLSearchParams({
        userId: session.user.id,
        userLogin: session.user.login,
        ...(request.query.projectId ? { projectId: request.query.projectId } : {}),
      });
      const res = await callFileApiJson<{ links: FileBusinessLinkSummary[] }>(
        fileApi,
        `/api/v1/references/${encodeURIComponent(request.params.id)}/links?${qs.toString()}`,
        { method: 'GET' }
      );
      if (!res.ok) return sendError(reply, res.status, res.code, res.message, request.id);
      return reply.code(200).send(res.data);
    }
  );

  typedApp.post(
    '/api/v1/files-bridge/commit-links',
    { schema: { hide: true, body: CommitBusinessFileLinksInputSchema } },
    async (request, reply) => {
      const session = await authSession(request, reply);
      if (!session) return;
      const fileApi = requireFileServiceConfigured(config, reply, request.id);
      if (!fileApi) return;
      try {
        const committed = await commitBusinessAttachmentLinks({
          pool,
          config,
          fileApi,
          session,
          platformClient,
          tokenCache,
          body: request.body,
          requestId: request.id,
        });
        return reply.code(200).send(committed);
      } catch (err) {
        if (err instanceof AttachmentLinkCommitError) {
          return reply.code(err.statusCode).send({
            error: {
              code: err.code,
              message: err.message,
              requestId: request.id,
              details: err.details,
            },
          });
        }
        throw err;
      }
    }
  );

  typedApp.post(
    '/api/v1/files-bridge/import-oss',
    {
      schema: {
        hide: true,
        body: z.object({
          ossId: z.string().trim().min(1).max(128),
          projectId: z.string().trim().min(1).max(128).optional(),
          projectName: z.string().trim().min(1).max(240).optional(),
          projectCode: z.string().trim().max(128).optional(),
          category: ProjectFileCategorySchema.optional(),
        }),
      },
    },
    async (request, reply) => {
      const session = await authSession(request, reply);
      if (!session) return;
      const fileApi = requireFileServiceConfigured(config, reply, request.id);
      if (!fileApi) return;
      try {
        const item = await importEnterpriseOssIntoFiles({
          pool,
          config,
          fileApi,
          session,
          platformClient,
          tokenCache,
          ossId: request.body.ossId,
          projectId: request.body.projectId,
          projectName: request.body.projectName,
          projectCode: request.body.projectCode,
          category: request.body.category,
          requestId: request.id,
        });
        return reply.code(200).send({ item });
      } catch (err) {
        return sendError(
          reply,
          502,
          'OSS_IMPORT_FAILED',
          err instanceof Error ? err.message : '导入企业 OSS 附件至统一文件中心失败',
          request.id
        );
      }
    }
  );

  typedApp.post(
    '/api/v1/files-bridge/holds/:holdId/release',
    { schema: { hide: true, params: z.object({ holdId: z.string().uuid() }) } },
    async (request, reply) => {
      const session = await authSession(request, reply);
      if (!session) return;
      const fileApi = requireFileServiceConfigured(config, reply, request.id);
      if (!fileApi) return;
      const res = await callFileApiJson(fileApi, '/api/v1/internal/submissions/release', {
        method: 'POST',
        body: { holdId: request.params.holdId, actorUserId: session.user.id },
      });
      if (!res.ok) return sendError(reply, res.status, res.code, res.message, request.id);
      return reply.code(200).send({ ok: true });
    }
  );
}
