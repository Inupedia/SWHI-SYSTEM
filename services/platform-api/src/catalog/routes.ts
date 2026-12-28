import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import {
  AppCapabilitySchema,
  AppManifestSchema,
  type AppCapability,
  type GrantedApp,
} from '@swhi/system-contracts';
import { recordAuditEvent } from '../audit/audit-service.js';
import type { AuthProvider } from '../auth/auth-provider.js';
import type { PlatformApiConfig } from '../config/env.js';
import type { PlatformEventBus } from '../events/bus.js';
import { sendApiError } from '../middleware/security.js';
import { clearSessionCookie, requireAdminSession, requireUnlockedSession } from '../middleware/session.js';
import {
  AdminAppsListResponseSchema,
  AdminGrantAppRequestSchema,
  AdminRevokeAppRequestSchema,
  AdminUpsertAppRequestSchema,
  AdminUpsertAppResponseSchema,
  ApiErrorEnvelopeSchema,
  AppIdParamsSchema,
  MyAppsQuerySchema,
  MyAppsResponseSchema,
  OkResponseSchema,
} from '../schemas.js';

export function registerCatalogRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig,
  authProvider?: AuthProvider,
  eventBus?: PlatformEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  // Returns ONLY enabled apps explicitly granted to current user, with effective capabilities = declared ∩ granted
  typedApp.get(
    '/api/v1/me/apps',
    {
      schema: {
        tags: ['Catalog'],
        summary: 'List enabled applications granted to the current user',
        operationId: 'listMyApps',
        security: [{ sessionCookie: [] }],
        querystring: MyAppsQuerySchema,
        response: {
          200: MyAppsResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireUnlockedSession(request, reply, config, false)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;

      if (authProvider?.refreshSessionAuthorization) {
        const force = request.query.refresh === '1';
        const refreshed = await authProvider.refreshSessionAuthorization(
          session.sessionId,
          session.userId,
          { force }
        );
        if (refreshed.status === 'revoked') {
          clearSessionCookie(reply, config);
          request.log.info(
            { sessionId: session.sessionId, reason: refreshed.reason },
            'Enterprise session revoked during app catalog load'
          );
          return sendApiError(
            reply,
            401,
            'UNAUTHENTICATED',
            '企业登录态已失效或权限已变更，请重新登录',
            request.id
          );
        }
        if (refreshed.status === 'unavailable') {
          request.log.warn(
            { sessionId: session.sessionId, force },
            'Enterprise authorization refresh unavailable during app catalog load'
          );
          if (force) {
            return sendApiError(
              reply,
              503,
              'IDENTITY_UNAVAILABLE',
              '企业权限服务暂时不可用，未能刷新最新授权',
              request.id
            );
          }
        }
      }

      const res = await pool.query<{
        id: string;
        manifest: unknown;
        enabled: boolean;
        revision: number;
        allowed_capabilities: string[];
        granted_permissions: string[];
      }>(
        `SELECT a.id, a.manifest, a.enabled, a.revision, g.allowed_capabilities, g.granted_permissions
         FROM app_grants g
         INNER JOIN apps a ON a.id = g.app_id
         WHERE g.user_id = $1 AND a.enabled = true
         ORDER BY a.id ASC`,
        [session.userId]
      );

      const apps: GrantedApp[] = [];
      for (const row of res.rows) {
        const parsedManifest = AppManifestSchema.safeParse(row.manifest);
        if (!parsedManifest.success) continue;
        const manifest = parsedManifest.data;
        const grantedSet = new Set(
          row.allowed_capabilities.filter((c): c is AppCapability => AppCapabilitySchema.safeParse(c).success)
        );
        const effectiveCapabilities = manifest.capabilities.filter((c) => grantedSet.has(c));
        apps.push({
          manifest,
          grantedCapabilities: effectiveCapabilities,
          grantedPermissions: Array.isArray(row.granted_permissions) ? row.granted_permissions : [],
          enabled: row.enabled,
          revision: row.revision,
        });
      }

      return reply.code(200).send({ apps });
    }
  );

  typedApp.get(
    '/api/v1/admin/apps',
    {
      schema: {
        tags: ['Admin'],
        summary: 'List all registered applications in the platform catalog',
        operationId: 'listAdminApps',
        security: [{ sessionCookie: [] }],
        response: {
          200: AdminAppsListResponseSchema,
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
      const res = await pool.query<{
        id: string;
        manifest: unknown;
        enabled: boolean;
        revision: number;
        updated_at: Date;
      }>(`SELECT id, manifest, enabled, revision, updated_at FROM apps ORDER BY id ASC`);

      return reply.code(200).send({
        apps: res.rows.flatMap((r) => {
          const parsedManifest = AppManifestSchema.safeParse(r.manifest);
          if (!parsedManifest.success) return [];
          return [
            {
              id: r.id,
              manifest: parsedManifest.data,
              enabled: r.enabled,
              revision: r.revision,
              updatedAt: new Date(r.updated_at).toISOString(),
            },
          ];
        }),
      });
    }
  );

  typedApp.put(
    '/api/v1/admin/apps/:appId',
    {
      schema: {
        tags: ['Admin'],
        summary: 'Register or update an application manifest in the platform catalog',
        operationId: 'upsertAdminApp',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: AppIdParamsSchema,
        body: AdminUpsertAppRequestSchema,
        response: {
          200: AdminUpsertAppResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireAdminSession(request, reply, config, true)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;
      const { appId } = request.params;
      const { manifest, enabled } = request.body;

      if (manifest.id !== appId) {
        return sendApiError(
          reply,
          400,
          'ID_MISMATCH',
          'Path appId must match manifest.id',
          request.id
        );
      }

      // P0-03: Explicitly refuse unimplemented trustMode in Phase 1.1
      if (manifest.trustMode === 'restricted_external') {
        return sendApiError(
          reply,
          400,
          'UNSUPPORTED_TRUST_MODE',
          'Phase 1.1 only enables trusted_internal and external_link apps; restricted_external is not yet supported',
          request.id
        );
      }

      // In production, forbid registering test category apps into production catalog (plan.md §7.2, T24)
      if (config.nodeEnv === 'production' && manifest.category === 'testing') {
        return sendApiError(
          reply,
          403,
          'TESTING_APP_FORBIDDEN',
          'Testing apps cannot be registered in production catalog',
          request.id
        );
      }

      // P1-04: Enforce ALLOWED_APP_ORIGINS allowlist for trusted_internal apps when configured
      if (
        manifest.trustMode === 'trusted_internal' &&
        config.allowedAppOrigins.length > 0
      ) {
        const unallowed = manifest.allowedOrigins.find(
          (origin) => !config.allowedAppOrigins.includes(origin)
        );
        if (unallowed) {
          return sendApiError(
            reply,
            400,
            'ORIGIN_NOT_ALLOWLISTED',
            `Origin "${unallowed}" is not in platform ALLOWED_APP_ORIGINS`,
            request.id
          );
        }
      }

      const res = await pool.query<{ revision: number }>(
        `INSERT INTO apps (id, manifest, enabled, revision)
         VALUES ($1, $2::jsonb, $3, 1)
         ON CONFLICT (id) DO UPDATE
         SET manifest = EXCLUDED.manifest,
             enabled = EXCLUDED.enabled,
             revision = apps.revision + 1,
             updated_at = now()
         RETURNING revision`,
        [appId, JSON.stringify(manifest), enabled]
      );

      await recordAuditEvent(pool, {
        actorId: session.userId,
        action: 'catalog.app.upsert',
        targetType: 'app',
        targetId: appId,
        outcome: 'success',
        requestId: request.id,
        metadata: { enabled, revision: res.rows[0]!.revision },
      });
      eventBus?.publishSync({
        topic: 'catalog.apps.changed',
        scope: { kind: 'broadcast' },
      });
      eventBus?.publishSync({
        topic: 'catalog.widgets.changed',
        scope: { kind: 'broadcast' },
      });

      return reply.code(200).send({
        id: appId,
        manifest,
        enabled,
        revision: res.rows[0]!.revision,
      });
    }
  );

  typedApp.post(
    '/api/v1/admin/grants',
    {
      schema: {
        tags: ['Admin'],
        summary: 'Grant or update an application capability grant for a user',
        operationId: 'upsertAdminGrant',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: AdminGrantAppRequestSchema,
        response: {
          200: OkResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireAdminSession(request, reply, config, true)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;
      const { userId, appId, allowedCapabilities } = request.body;

      const targetUser = await pool.query<{ auth_realm: string }>(
        `SELECT auth_realm FROM users WHERE id = $1`,
        [userId]
      );
      if (targetUser.rows[0] && targetUser.rows[0].auth_realm !== 'local') {
        return sendApiError(
          reply,
          403,
          'EXTERNAL_AUTHORIZATION',
          '企业账号应用授权由企业权限中心同步，不支持本地修改',
          request.id
        );
      }

      await pool.query(
        `INSERT INTO app_grants (user_id, app_id, allowed_capabilities, granted_by)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, app_id) DO UPDATE
         SET allowed_capabilities = EXCLUDED.allowed_capabilities,
             granted_by = EXCLUDED.granted_by,
             updated_at = now()`,
        [userId, appId, allowedCapabilities, session.userId]
      );

      await recordAuditEvent(pool, {
        actorId: session.userId,
        action: 'catalog.grant.upsert',
        targetType: 'app_grant',
        targetId: `${userId}:${appId}`,
        outcome: 'success',
        requestId: request.id,
        metadata: { capabilityCount: allowedCapabilities.length },
      });
      eventBus?.publishSync({
        topic: 'session.grants.changed',
        scope: { kind: 'users', userIds: [userId] },
      });

      return reply.code(200).send({ ok: true });
    }
  );

  typedApp.delete(
    '/api/v1/admin/grants',
    {
      schema: {
        tags: ['Admin'],
        summary: 'Revoke an application grant from a user',
        operationId: 'revokeAdminGrant',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: AdminRevokeAppRequestSchema,
        response: {
          200: OkResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireAdminSession(request, reply, config, true)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;
      const { userId, appId } = request.body;

      const targetUser = await pool.query<{ auth_realm: string }>(
        `SELECT auth_realm FROM users WHERE id = $1`,
        [userId]
      );
      if (targetUser.rows[0] && targetUser.rows[0].auth_realm !== 'local') {
        return sendApiError(
          reply,
          403,
          'EXTERNAL_AUTHORIZATION',
          '企业账号应用授权由企业权限中心同步，不支持本地修改',
          request.id
        );
      }

      await pool.query(`DELETE FROM app_grants WHERE user_id = $1 AND app_id = $2`, [
        userId,
        appId,
      ]);

      await recordAuditEvent(pool, {
        actorId: session.userId,
        action: 'catalog.grant.revoke',
        targetType: 'app_grant',
        targetId: `${userId}:${appId}`,
        outcome: 'success',
        requestId: request.id,
      });
      eventBus?.publishSync({
        topic: 'session.grants.changed',
        scope: { kind: 'users', userIds: [userId] },
      });

      return reply.code(200).send({ ok: true });
    }
  );
}
