import { Readable } from 'node:stream';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import {
  FileAttachmentItemSchema,
  FileRefSchema,
  ProjectFileCategorySchema,
  ResolvedBusinessResourceSchema,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';
import { registerSystemFilesActionRoutes } from './system-files-actions.js';

const ResolveBatchBodySchema = z.object({
  refs: z.array(FileRefSchema).min(1).max(50),
});

const SearchFilesQuerySchema = z.object({
  q: z.string().max(200).optional(),
  projectId: z.string().trim().max(128).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(25),
});

const FileIdParamsSchema = z.object({
  id: z.string().uuid(),
});

const FilePreviewParamsSchema = z.object({
  id: z.string().uuid(),
  representation: z.enum(['office', 'drawing', 'worksheet', 'pdf', 'image', 'text']),
});

const ContentQuerySchema = z.object({
  versionId: z.string().uuid().optional(),
  download: z.enum(['0', '1']).optional(),
});

const PreviewQuerySchema = z.object({
  versionId: z.string().uuid().optional(),
});

const UploadQuerySchema = z.object({
  projectId: z.string().trim().max(128).optional(),
  category: ProjectFileCategorySchema.optional(),
  fileName: z.string().trim().max(255).optional(),
});

const OFFICE_EXTS = new Set(['doc', 'docx', 'odt', 'xls', 'xlsx', 'ods', 'ppt', 'pptx', 'odp']);
const SHEET_EXTS = new Set(['xls', 'xlsx', 'ods']);

function inferPreviewRep(filename: string): 'office' | 'drawing' | 'worksheet' | null {
  const ext = filename.split('.').at(-1)?.toLowerCase() ?? '';
  if (ext === 'dwg') return 'drawing';
  if (SHEET_EXTS.has(ext)) return 'worksheet';
  if (OFFICE_EXTS.has(ext)) return 'office';
  return null;
}

export function getFileApiConfig(config: PlatformApiConfig): { baseUrl: string; token: string } | null {
  const baseUrl = config.fileApiInternalUrl?.trim().replace(/\/+$/, '');
  const token = config.fileApiProviderToken?.trim();
  if (!baseUrl || !token) return null;
  return { baseUrl, token };
}

function applySameOriginEmbedHeaders(reply: FastifyReply): void {
  reply.header('X-Frame-Options', 'SAMEORIGIN');
  reply.header(
    'Content-Security-Policy',
    "default-src 'none'; frame-ancestors 'self'; img-src 'self' data: blob:; style-src 'unsafe-inline'"
  );
  reply.header('X-Content-Type-Options', 'nosniff');
}

export function registerSystemFilesRoutes(
  app: FastifyInstance,
  config: PlatformApiConfig,
  pool?: Pool
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  registerSystemFilesActionRoutes(app, config, getFileApiConfig, pool);

  // 1. Batch resolve FileRef metadata for Host Quick Preview / Picker
  typedApp.post(
    '/api/v1/system-files/resolve-batch',
    {
      schema: {
        hide: true,
        tags: ['SystemFiles'],
        body: ResolveBatchBodySchema,
      },
    },
    async (request, reply) => {
      const session = requireUnlockedSession(request, reply, config, true);
      if (!session) return;
      const upstream = getFileApiConfig(config);
      if (!upstream) {
        return sendApiError(
          reply,
          503,
          'FILE_SERVICE_UNAVAILABLE',
          '统一文件服务当前不可用',
          request.id
        );
      }

      try {
        const res = await fetch(`${upstream.baseUrl}/api/v1/internal/references/resolve-batch`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${upstream.token}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            actorUserId: session.user.id,
            actorLogin: session.user.enterpriseLogin ?? session.user.login,
            actorRoles: session.user.roles,
            refs: request.body.refs,
          }),
          signal: AbortSignal.timeout(10_000),
        });
        const raw = (await res.json().catch(() => null)) as { items?: unknown[] } | null;
        if (!res.ok || !raw || !Array.isArray(raw.items)) {
          return sendApiError(
            reply,
            res.status >= 400 && res.status < 500 ? res.status : 503,
            'FILE_RESOLVE_FAILED',
            '解析文件引用失败',
            request.id
          );
        }
        const items = raw.items
          .map((item) => FileAttachmentItemSchema.safeParse(item))
          .filter((r) => r.success)
          .map((r) => ({
            ...r.data,
            previewRepresentation:
              r.data.status === 'available' ? inferPreviewRep(r.data.name) : null,
          }));
        return reply.code(200).send({ items });
      } catch {
        return sendApiError(reply, 503, 'FILE_SERVICE_UNAVAILABLE', '无法连接统一文件服务', request.id);
      }
    }
  );

  // 2. Search authorized managed files for Host Quick File Picker
  typedApp.get(
    '/api/v1/system-files/search',
    {
      schema: {
        hide: true,
        tags: ['SystemFiles'],
        querystring: SearchFilesQuerySchema,
      },
    },
    async (request, reply) => {
      const session = requireUnlockedSession(request, reply, config, false);
      if (!session) return;
      const upstream = getFileApiConfig(config);
      if (!upstream) {
        return sendApiError(reply, 503, 'FILE_SERVICE_UNAVAILABLE', '统一文件服务当前不可用', request.id);
      }

      try {
        const res = await fetch(`${upstream.baseUrl}/api/v1/internal/collaboration/search`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${upstream.token}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            actor: {
              userId: session.user.id,
              login: session.user.enterpriseLogin ?? session.user.login,
              roles: session.user.roles,
            },
            query: request.query.q ?? '',
            ...(request.query.projectId ? { projectId: request.query.projectId } : {}),
            limit: request.query.limit,
          }),
          signal: AbortSignal.timeout(10_000),
        });
        const raw = (await res.json().catch(() => null)) as { items?: unknown[] } | null;
        if (!res.ok || !raw || !Array.isArray(raw.items)) {
          return sendApiError(reply, 503, 'FILE_SEARCH_FAILED', '搜索企业文件失败', request.id);
        }
        const items = raw.items
          .map((item) => ResolvedBusinessResourceSchema.safeParse(item))
          .filter((r) => r.success)
          .map((r) => r.data);
        return reply.code(200).send({ items });
      } catch {
        return sendApiError(reply, 503, 'FILE_SERVICE_UNAVAILABLE', '无法连接统一文件服务', request.id);
      }
    }
  );

  // 3. Direct streaming file content proxy (PDF, images, text, media, download)
  typedApp.get(
    '/api/v1/system-files/:id/content',
    {
      schema: {
        hide: true,
        tags: ['SystemFiles'],
        params: FileIdParamsSchema,
        querystring: ContentQuerySchema,
      },
    },
    async (request, reply) => {
      const session = requireUnlockedSession(request, reply, config, false);
      if (!session) return;
      const upstream = getFileApiConfig(config);
      if (!upstream) {
        return sendApiError(reply, 503, 'FILE_SERVICE_UNAVAILABLE', '统一文件服务当前不可用', request.id);
      }

      const qs = new URLSearchParams({
        actorUserId: session.user.id,
        actorLogin: session.user.enterpriseLogin ?? session.user.login,
      });
      if (request.query.versionId) qs.set('versionId', request.query.versionId);
      if (request.query.download) qs.set('download', request.query.download);

      const headers: Record<string, string> = {
        Authorization: `Bearer ${upstream.token}`,
        'x-swhi-actor-roles': JSON.stringify(session.user.roles),
      };
      if (typeof request.headers.range === 'string') headers.Range = request.headers.range;
      if (typeof request.headers['if-range'] === 'string') headers['If-Range'] = request.headers['if-range'];

      try {
        const res = await fetch(
          `${upstream.baseUrl}/api/v1/internal/files/${encodeURIComponent(request.params.id)}/content?${qs.toString()}`,
          { method: 'GET', headers, signal: AbortSignal.timeout(60_000) }
        );
        if (!res.ok && res.status !== 206) {
          const errJson = (await res.json().catch(() => null)) as {
            error?: { code?: string; message?: string };
          } | null;
          return sendApiError(
            reply,
            res.status,
            errJson?.error?.code ?? 'FILE_CONTENT_ERROR',
            errJson?.error?.message ?? '无法读取文件内容',
            request.id
          );
        }
        applySameOriginEmbedHeaders(reply);
        for (const h of [
          'content-type',
          'content-length',
          'content-range',
          'accept-ranges',
          'content-disposition',
          'etag',
          'x-swhi-watermark',
          'x-swhi-access-tier',
        ]) {
          const val = res.headers.get(h);
          if (val) reply.header(h, val);
        }
        reply.code(res.status);
        if (!res.body) return reply.send();
        return reply.send(Readable.fromWeb(res.body as unknown as NodeReadableStream));
      } catch {
        return sendApiError(reply, 503, 'FILE_SERVICE_UNAVAILABLE', '文件内容流加载失败', request.id);
      }
    }
  );

  // 4. Direct converted preview proxy backed by file-api -> files-preview sidecar
  typedApp.get(
    '/api/v1/system-files/:id/preview/:representation',
    {
      schema: {
        hide: true,
        tags: ['SystemFiles'],
        params: FilePreviewParamsSchema,
        querystring: PreviewQuerySchema,
      },
    },
    async (request, reply) => {
      const session = requireUnlockedSession(request, reply, config, false);
      if (!session) return;
      const upstream = getFileApiConfig(config);
      if (!upstream) {
        return sendApiError(reply, 503, 'FILE_SERVICE_UNAVAILABLE', '统一文件服务当前不可用', request.id);
      }

      const qs = new URLSearchParams({
        actorUserId: session.user.id,
        actorLogin: session.user.enterpriseLogin ?? session.user.login,
      });
      if (request.query.versionId) qs.set('versionId', request.query.versionId);

      try {
        const res = await fetch(
          `${upstream.baseUrl}/api/v1/internal/files/${encodeURIComponent(request.params.id)}/preview/${encodeURIComponent(request.params.representation)}?${qs.toString()}`,
          {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${upstream.token}`,
              'x-swhi-actor-roles': JSON.stringify(session.user.roles),
            },
            signal: AbortSignal.timeout(68_000),
          }
        );
        if (!res.ok) {
          const errJson = (await res.json().catch(() => null)) as {
            error?: { code?: string; message?: string };
          } | null;
          return sendApiError(
            reply,
            res.status,
            errJson?.error?.code ?? 'PREVIEW_UNAVAILABLE',
            errJson?.error?.message ?? '无法生成文件预览',
            request.id
          );
        }
        applySameOriginEmbedHeaders(reply);
        for (const h of ['content-type', 'content-length', 'x-swhi-watermark', 'x-swhi-access-tier']) {
          const val = res.headers.get(h);
          if (val) reply.header(h, val);
        }
        reply.code(200);
        if (!res.body) return reply.send();
        return reply.send(Readable.fromWeb(res.body as unknown as NodeReadableStream));
      } catch {
        return sendApiError(reply, 503, 'PREVIEW_UNAVAILABLE', '文件预览服务暂时不可用', request.id);
      }
    }
  );

  // 5. Scoped multipart upload proxy for Host Quick File Picker
  void app.register(async (uploadScope) => {
    uploadScope.addContentTypeParser('multipart/form-data', (_req, payload, done) => {
      done(null, payload);
    });

    uploadScope.withTypeProvider<ZodTypeProvider>().post(
      '/api/v1/system-files/upload',
      {
        schema: {
          hide: true,
          tags: ['SystemFiles'],
          querystring: UploadQuerySchema,
        },
      },
      async (request, reply) => {
        const session = requireUnlockedSession(request, reply, config, true);
        if (!session) return;
        const upstream = getFileApiConfig(config);
        if (!upstream) {
          return sendApiError(reply, 503, 'FILE_SERVICE_UNAVAILABLE', '统一文件服务当前不可用', request.id);
        }
        const contentType = request.headers['content-type'];
        if (!contentType || !contentType.startsWith('multipart/form-data')) {
          return sendApiError(reply, 400, 'INVALID_CONTENT_TYPE', 'Multipart form data required', request.id);
        }

        const qs = new URLSearchParams({
          actorUserId: session.user.id,
          actorLogin: session.user.enterpriseLogin ?? session.user.login,
          purpose: 'reference',
        });
        if (request.query.projectId) qs.set('projectId', request.query.projectId);
        if (request.query.category) qs.set('category', request.query.category);
        if (request.query.fileName) qs.set('fileName', request.query.fileName);

        try {
          const bodyStream = request.body as Readable;
          const res = await fetch(
            `${upstream.baseUrl}/api/v1/internal/files/upload?${qs.toString()}`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${upstream.token}`,
                'Content-Type': contentType,
                'x-swhi-actor-roles': JSON.stringify(session.user.roles),
              },
              body: Readable.toWeb(bodyStream) as unknown as NonNullable<RequestInit['body']>,
              duplex: 'half',
              signal: AbortSignal.timeout(120_000),
            }
          );
          const raw = await res.json().catch(() => null);
          if (!res.ok) {
            const errObj = raw as { error?: { code?: string; message?: string } } | null;
            return sendApiError(
              reply,
              res.status,
              errObj?.error?.code ?? 'UPLOAD_FAILED',
              errObj?.error?.message ?? '上传文件失败',
              request.id
            );
          }
          return reply.code(201).send(raw);
        } catch {
          return sendApiError(reply, 503, 'FILE_SERVICE_UNAVAILABLE', '文件上传代理失败', request.id);
        }
      }
    );
  });
}
