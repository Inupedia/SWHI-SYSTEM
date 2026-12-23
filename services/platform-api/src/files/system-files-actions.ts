import {
  FileAccessExplanationSchema,
  FileAccessTierSchema,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';

const FileIdParamsSchema = z.object({
  id: z.string().uuid(),
});

const AccessExplainQuerySchema = z.object({
  versionId: z.string().uuid().optional(),
});

const RequestAccessBodySchema = z.object({
  versionId: z.string().uuid().optional(),
  requestedTier: FileAccessTierSchema.default('download_watermarked'),
  reason: z.string().trim().max(240).optional(),
});

const SaveToPersonalBodySchema = z.object({
  versionId: z.string().uuid().optional(),
});

export function registerSystemFilesActionRoutes(
  app: FastifyInstance,
  config: PlatformApiConfig,
  getFileApiConfig: (cfg: PlatformApiConfig) => { baseUrl: string; token: string } | null,
  pool?: Pool
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  // 6. Access explanation for System Quick Preview denied state
  typedApp.get(
    '/api/v1/system-files/:id/access-explain',
    {
      schema: {
        hide: true,
        tags: ['SystemFiles'],
        params: FileIdParamsSchema,
        querystring: AccessExplainQuerySchema,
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
          `${upstream.baseUrl}/api/v1/internal/resources/${encodeURIComponent(request.params.id)}/access-explain?${qs.toString()}`,
          {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${upstream.token}`,
              Accept: 'application/json',
              'x-swhi-actor-roles': JSON.stringify(session.user.roles),
            },
            signal: AbortSignal.timeout(8_000),
          }
        );
        const raw = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        if (!res.ok || !raw) {
          return sendApiError(
            reply,
            res.status >= 400 && res.status < 500 ? res.status : 503,
            'ACCESS_EXPLAIN_FAILED',
            '无法获取文件权限诊断信息',
            request.id
          );
        }
        const parsed = FileAccessExplanationSchema.safeParse(raw);
        if (!parsed.success) {
          return sendApiError(reply, 502, 'INVALID_UPSTREAM_RESPONSE', '文件权限诊断响应格式异常', request.id);
        }
        return reply.code(200).send({
          ...parsed.data,
          canRequestAccess: Boolean(raw.canRequestAccess),
        });
      } catch {
        return sendApiError(reply, 503, 'FILE_SERVICE_UNAVAILABLE', '无法连接统一文件服务', request.id);
      }
    }
  );

  // 7. Request access to a forbidden file — notifies owner / space admins via platform notifications
  typedApp.post(
    '/api/v1/system-files/:id/request-access',
    {
      schema: {
        hide: true,
        tags: ['SystemFiles'],
        params: FileIdParamsSchema,
        body: RequestAccessBodySchema,
      },
    },
    async (request, reply) => {
      const session = requireUnlockedSession(request, reply, config, true);
      if (!session) return;
      const upstream = getFileApiConfig(config);
      if (!upstream) {
        return sendApiError(reply, 503, 'FILE_SERVICE_UNAVAILABLE', '统一文件服务当前不可用', request.id);
      }

      try {
        const res = await fetch(
          `${upstream.baseUrl}/api/v1/internal/resources/${encodeURIComponent(request.params.id)}/access-request`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${upstream.token}`,
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({
              actorUserId: session.user.id,
              actorLogin: session.user.enterpriseLogin ?? session.user.login,
              actorDisplayName: session.user.displayName,
              ...(request.body.versionId ? { versionId: request.body.versionId } : {}),
              requestedTier: request.body.requestedTier,
              ...(request.body.reason ? { reason: request.body.reason } : {}),
            }),
            signal: AbortSignal.timeout(8_000),
          }
        );
        const raw = (await res.json().catch(() => null)) as {
          ok?: boolean;
          approverUserIds?: string[];
          fileRoute?: string;
          resourceLabel?: string;
          error?: { code?: string; message?: string };
        } | null;
        if (!res.ok || !raw?.ok) {
          return sendApiError(
            reply,
            res.status >= 400 && res.status < 500 ? res.status : 503,
            raw?.error?.code ?? 'ACCESS_REQUEST_FAILED',
            raw?.error?.message ?? '提交访问申请失败',
            request.id
          );
        }

        const approverIds = Array.isArray(raw.approverUserIds) ? raw.approverUserIds : [];
        let notifiedCount = 0;
        if (pool && approverIds.length > 0) {
          const requester = session.user.displayName || session.user.login;
          const fileName = (raw.resourceLabel || '文件').slice(0, 48);
          const title = `${requester} 申请访问「${fileName}」`.slice(0, 80);
          const reasonPart = request.body.reason ? `说明：${request.body.reason}` : '请前往文件中心共享面板审核授权';
          const bodyText = `${requester}（${session.user.login}）申请访问文件「${fileName}」。${reasonPart}`.slice(0, 280);
          const actionJson = JSON.stringify({
            kind: 'open-app',
            appId: 'files.workspace',
            route: raw.fileRoute || '/',
            label: '前往授权',
          });
          await pool.query(
            `INSERT INTO notifications (user_id, source_type, source_app_id, source_label, title, body, action)
             SELECT uid, 'app', 'files.workspace', '文件中心（权限申请）', $2, $3, $4::jsonb
             FROM unnest($1::uuid[]) AS uid`,
            [approverIds, title, bodyText, actionJson]
          );
          notifiedCount = approverIds.length;
        }

        return reply.code(200).send({
          ok: true,
          notifiedCount,
        });
      } catch {
        return sendApiError(reply, 503, 'FILE_SERVICE_UNAVAILABLE', '提交访问申请失败，请稍后重试', request.id);
      }
    }
  );

  // 8. Zero-copy "Save to My Files" for recipients with download permission
  typedApp.post(
    '/api/v1/system-files/:id/save-to-personal',
    {
      schema: {
        hide: true,
        tags: ['SystemFiles'],
        params: FileIdParamsSchema,
        body: SaveToPersonalBodySchema,
      },
    },
    async (request, reply) => {
      const session = requireUnlockedSession(request, reply, config, true);
      if (!session) return;
      const upstream = getFileApiConfig(config);
      if (!upstream) {
        return sendApiError(reply, 503, 'FILE_SERVICE_UNAVAILABLE', '统一文件服务当前不可用', request.id);
      }

      try {
        const res = await fetch(
          `${upstream.baseUrl}/api/v1/internal/files/${encodeURIComponent(request.params.id)}/save-to-personal`,
          {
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
              ...(request.body.versionId ? { versionId: request.body.versionId } : {}),
            }),
            signal: AbortSignal.timeout(10_000),
          }
        );
        const raw = (await res.json().catch(() => null)) as {
          ok?: boolean;
          nodeId?: string;
          name?: string;
          error?: { code?: string; message?: string };
        } | null;
        if (!res.ok || !raw?.ok) {
          return sendApiError(
            reply,
            res.status >= 400 && res.status < 500 ? res.status : 503,
            raw?.error?.code ?? 'SAVE_FAILED',
            raw?.error?.message ?? '保存到我的文件失败',
            request.id
          );
        }
        return reply.code(201).send({
          ok: true,
          nodeId: raw.nodeId,
          name: raw.name,
        });
      } catch {
        return sendApiError(reply, 503, 'FILE_SERVICE_UNAVAILABLE', '无法连接统一文件服务', request.id);
      }
    }
  );
}
