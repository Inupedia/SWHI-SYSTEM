import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import {
  AdminGrantAppRequestSchema,
  AdminRevokeAppRequestSchema,
  AdminUpsertAppRequestSchema,
  AppCapabilitySchema,
  AppIdSchema,
  AppManifestSchema,
  type AppCapability,
  type GrantedApp,
} from '@swhi/system-contracts';
import { recordAuditEvent } from '../audit/audit-service.js';
import type { AuthProvider } from '../auth/auth-provider.js';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { requireAdminSession, requireUnlockedSession } from '../middleware/session.js';

export function registerCatalogRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig,
  authProvider?: AuthProvider
): void {
  // Returns ONLY enabled apps explicitly granted to current user, with effective capabilities = declared ∩ granted
  app.get('/api/v1/me/apps', async (request, reply) => {
    const session = requireUnlockedSession(request, reply, config, false);
    if (!session) return;

    if (authProvider?.refreshSessionAuthorization) {
      const force = (request.query as { refresh?: string } | undefined)?.refresh === '1';
      await authProvider.refreshSessionAuthorization(session.sessionId, session.userId, { force });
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
  });

  app.get('/api/v1/admin/apps', async (request, reply) => {
    const session = requireAdminSession(request, reply, config, false);
    if (!session) return;

    const res = await pool.query<{
      id: string;
      manifest: unknown;
      enabled: boolean;
      revision: number;
      updated_at: Date;
    }>(`SELECT id, manifest, enabled, revision, updated_at FROM apps ORDER BY id ASC`);

    return reply.code(200).send({
      apps: res.rows.map((r) => ({
        id: r.id,
        manifest: r.manifest,
        enabled: r.enabled,
        revision: r.revision,
        updatedAt: new Date(r.updated_at).toISOString(),
      })),
    });
  });

  app.put('/api/v1/admin/apps/:appId', async (request, reply) => {
    const session = requireAdminSession(request, reply, config, true);
    if (!session) return;

    const appIdParam = (request.params as { appId?: string }).appId ?? '';
    const validId = AppIdSchema.safeParse(appIdParam);
    if (!validId.success) {
      return sendApiError(reply, 400, 'INVALID_APP_ID', 'Invalid appId parameter', request.id);
    }

    const parsed = AdminUpsertAppRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendApiError(
        reply,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid app manifest',
        request.id
      );
    }

    if (parsed.data.manifest.id !== validId.data) {
      return sendApiError(
        reply,
        400,
        'ID_MISMATCH',
        'Path appId must match manifest.id',
        request.id
      );
    }

    // P0-03: Explicitly refuse unimplemented trustMode in Phase 1.1
    if (parsed.data.manifest.trustMode === 'restricted_external') {
      return sendApiError(
        reply,
        400,
        'UNSUPPORTED_TRUST_MODE',
        'Phase 1.1 only enables trusted_internal and external_link apps; restricted_external is not yet supported',
        request.id
      );
    }

    // In production, forbid registering test category apps into production catalog (plan.md §7.2, T24)
    if (config.nodeEnv === 'production' && parsed.data.manifest.category === 'testing') {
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
      parsed.data.manifest.trustMode === 'trusted_internal' &&
      config.allowedAppOrigins.length > 0
    ) {
      const unallowed = parsed.data.manifest.allowedOrigins.find(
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
      [validId.data, JSON.stringify(parsed.data.manifest), parsed.data.enabled]
    );

    await recordAuditEvent(pool, {
      actorId: session.userId,
      action: 'catalog.app.upsert',
      targetType: 'app',
      targetId: validId.data,
      outcome: 'success',
      requestId: request.id,
      metadata: { enabled: parsed.data.enabled, revision: res.rows[0]!.revision },
    });

    return reply.code(200).send({
      id: validId.data,
      manifest: parsed.data.manifest,
      enabled: parsed.data.enabled,
      revision: res.rows[0]!.revision,
    });
  });

  app.post('/api/v1/admin/grants', async (request, reply) => {
    const session = requireAdminSession(request, reply, config, true);
    if (!session) return;

    const parsed = AdminGrantAppRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendApiError(reply, 400, 'VALIDATION_ERROR', 'Invalid grant payload', request.id);
    }

    await pool.query(
      `INSERT INTO app_grants (user_id, app_id, allowed_capabilities, granted_by)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, app_id) DO UPDATE
       SET allowed_capabilities = EXCLUDED.allowed_capabilities,
           granted_by = EXCLUDED.granted_by,
           updated_at = now()`,
      [
        parsed.data.userId,
        parsed.data.appId,
        parsed.data.allowedCapabilities,
        session.userId,
      ]
    );

    await recordAuditEvent(pool, {
      actorId: session.userId,
      action: 'catalog.grant.upsert',
      targetType: 'app_grant',
      targetId: `${parsed.data.userId}:${parsed.data.appId}`,
      outcome: 'success',
      requestId: request.id,
      metadata: { capabilityCount: parsed.data.allowedCapabilities.length },
    });

    return reply.code(200).send({ ok: true });
  });

  app.delete('/api/v1/admin/grants', async (request, reply) => {
    const session = requireAdminSession(request, reply, config, true);
    if (!session) return;

    const parsed = AdminRevokeAppRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendApiError(reply, 400, 'VALIDATION_ERROR', 'Invalid revoke payload', request.id);
    }

    await pool.query(`DELETE FROM app_grants WHERE user_id = $1 AND app_id = $2`, [
      parsed.data.userId,
      parsed.data.appId,
    ]);

    await recordAuditEvent(pool, {
      actorId: session.userId,
      action: 'catalog.grant.revoke',
      targetType: 'app_grant',
      targetId: `${parsed.data.userId}:${parsed.data.appId}`,
      outcome: 'success',
      requestId: request.id,
    });

    return reply.code(200).send({ ok: true });
  });
}
