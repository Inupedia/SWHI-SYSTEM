import { verifyBearerServiceCaller } from '@swhi/service-kit';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { FileApiConfig, FileInternalCallerId } from '../config/env.js';
import {
  datahubMenuPermissionLevel,
  favoriteActorMatchSql,
  isLocationPermittedForActor,
  membershipActorMatchSql,
  personalOwnerMatchSql,
  type FileActor,
} from '../auth/scope.js';
import {
  ApiErrorEnvelopeSchema,
  ProviderWidgetSummaryBodySchema,
  WidgetFileListDataSchema,
  WidgetMetricDataSchema,
} from '../schemas.js';
import { formatDisplayName, userDisplayNameSubquerySql } from './files/shared.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

export function requireProviderToken(
  request: FastifyRequest,
  reply: FastifyReply,
  config: FileApiConfig,
  allowedCallers?: readonly FileInternalCallerId[]
): boolean {
  const callers = config.callerCredentials ?? [];
  const verified = verifyBearerServiceCaller<FileInternalCallerId>(request, reply, {
    callers,
    fallback: config.providerToken
      ? { callerId: 'platform', token: config.providerToken }
      : null,
    allowFallback: callers.length === 0,
    allowedCallers,
    errorCode: 'UNAUTHORIZED_PROVIDER',
  });
  return verified !== null;
}

export interface ProviderActorInput {
  userId?: string;
  userLogin?: string;
  userDisplayName?: string;
  userRoles?: string[];
}

export async function resolveProviderActor(
  pool: Pool,
  body: ProviderActorInput
): Promise<{ id: string | null; login: string; displayName?: string; roles?: string[] } | null> {
  const userId = body.userId?.trim() || null;
  const validUserId = isUuid(userId) ? userId : null;
  const bodyLogin = body.userLogin?.trim() || null;
  const bodyDisplayName = body.userDisplayName?.trim() || null;
  const bodyRoles = Array.isArray(body.userRoles) ? body.userRoles : null;

  if (bodyLogin) {
    if (userId) {
      if (bodyRoles !== null) {
        await pool
          .query(
            `INSERT INTO fs_platform_users (platform_user_id, user_login, display_name, user_roles, updated_at)
             VALUES ($1, $2, NULLIF($3, ''), $4::jsonb, now())
             ON CONFLICT (platform_user_id)
             DO UPDATE SET user_login = EXCLUDED.user_login,
                           display_name = COALESCE(EXCLUDED.display_name, fs_platform_users.display_name),
                           user_roles = EXCLUDED.user_roles,
                           updated_at = now()`,
            [userId, bodyLogin, bodyDisplayName ?? '', JSON.stringify(bodyRoles)]
          )
          .catch(() => {});
        return {
          id: validUserId,
          login: bodyLogin,
          ...(bodyDisplayName ? { displayName: bodyDisplayName } : {}),
          roles: bodyRoles,
        };
      }
      // Preserve previously recorded roles when a caller omits userRoles
      const upsertRes = await pool
        .query<{ user_roles: unknown; display_name: string | null }>(
          `INSERT INTO fs_platform_users (platform_user_id, user_login, display_name, user_roles, updated_at)
           VALUES ($1, $2, NULLIF($3, ''), '[]'::jsonb, now())
           ON CONFLICT (platform_user_id)
           DO UPDATE SET user_login = EXCLUDED.user_login,
                         display_name = COALESCE(EXCLUDED.display_name, fs_platform_users.display_name),
                         updated_at = now()
           RETURNING user_roles, display_name`,
          [userId, bodyLogin, bodyDisplayName ?? '']
        )
        .catch(() => ({ rows: [] as Array<{ user_roles: unknown; display_name: string | null }> }));
      const persisted = upsertRes.rows[0]?.user_roles;
      const persistedRoles = Array.isArray(persisted)
        ? persisted.filter((r): r is string => typeof r === 'string')
        : undefined;
      const resolvedDisplay = bodyDisplayName || upsertRes.rows[0]?.display_name || undefined;
      return {
        id: validUserId,
        login: bodyLogin,
        ...(resolvedDisplay ? { displayName: resolvedDisplay } : {}),
        ...(persistedRoles ? { roles: persistedRoles } : {}),
      };
    }
    return {
      id: validUserId,
      login: bodyLogin,
      ...(bodyDisplayName ? { displayName: bodyDisplayName } : {}),
      ...(bodyRoles !== null ? { roles: bodyRoles } : {}),
    };
  }

  if (userId) {
    const res = await pool.query<{ user_login: string; display_name: string | null; user_roles: unknown }>(
      `SELECT user_login, display_name, user_roles FROM fs_platform_users WHERE platform_user_id = $1`,
      [userId]
    );
    const row = res.rows[0];
    if (row) {
      if (bodyDisplayName && !row.display_name) {
        await pool
          .query(
            `UPDATE fs_platform_users SET display_name = $2, updated_at = now() WHERE platform_user_id = $1`,
            [userId, bodyDisplayName]
          )
          .catch(() => {});
      }
      const persistedRoles = Array.isArray(row.user_roles)
        ? row.user_roles.filter((r): r is string => typeof r === 'string')
        : undefined;
      const resolvedDisplay = bodyDisplayName || row.display_name || undefined;
      return {
        id: validUserId,
        login: row.user_login,
        ...(resolvedDisplay ? { displayName: resolvedDisplay } : {}),
        ...(bodyRoles !== null ? { roles: bodyRoles } : persistedRoles ? { roles: persistedRoles } : {}),
      };
    }
    if (validUserId) {
      const sess = await pool.query<{ user_login: string; user_display_name: string | null }>(
        `SELECT user_login, user_display_name FROM fs_business_sessions WHERE user_id = $1::uuid ORDER BY created_at DESC LIMIT 1`,
        [validUserId]
      );
      if (sess.rows[0]) {
        const resolvedDisplay = bodyDisplayName || sess.rows[0].user_display_name || undefined;
        return {
          id: validUserId,
          login: sess.rows[0].user_login,
          ...(resolvedDisplay ? { displayName: resolvedDisplay } : {}),
          ...(bodyRoles !== null ? { roles: bodyRoles } : {}),
        };
      }
      // Valid UUID without prior Files login can still be checked by UUID-only identity
      return {
        id: validUserId,
        login: '',
        ...(bodyDisplayName ? { displayName: bodyDisplayName } : {}),
        ...(bodyRoles !== null ? { roles: bodyRoles } : {}),
      };
    }
  }
  return null;
}

export function toFileActor(actor: {
  id: string | null;
  login: string;
  displayName?: string;
  roles?: string[];
}): FileActor | null {
  if (!actor.id || !isUuid(actor.id)) return null;
  return {
    id: actor.id,
    login: actor.login,
    ...(actor.displayName ? { displayName: actor.displayName } : {}),
    ...(actor.roles ? { roles: actor.roles } : {}),
  };
}

function formatCompactBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

async function resolveWidgetScopeParams(pool: Pool, actor: { id: string | null; login: string; roles?: string[] }) {
  let grantedPermissions: string[] | undefined;
  if (actor.id && isUuid(actor.id)) {
    const sess = await pool
      .query<{ granted_permissions: unknown }>(
        `SELECT granted_permissions FROM fs_business_sessions
         WHERE user_id = $1::uuid AND revoked_at IS NULL AND expires_at > now() AND granted_permissions IS NOT NULL
         ORDER BY created_at DESC LIMIT 1`,
        [actor.id]
      )
      .catch(() => ({ rows: [] as Array<{ granted_permissions: unknown }> }));
    const raw = sess.rows[0]?.granted_permissions;
    if (Array.isArray(raw)) grantedPermissions = raw.filter((p): p is string => typeof p === 'string');
  }
  const fileActor: FileActor = {
    id: actor.id ?? '',
    login: actor.login,
    roles: actor.roles,
    ...(grantedPermissions ? { grantedPermissions } : {}),
  };
  const isPlatformAdmin = Boolean(actor.roles?.includes('platform_admin'));
  const dhLevel = datahubMenuPermissionLevel(fileActor);
  const permittedCategories = (
    ['personal', 'department', 'project', 'datahub', 'knowledge', 'location'] as const
  ).filter((cat) => isLocationPermittedForActor(cat, fileActor));
  const canReadDatahub =
    isPlatformAdmin ||
    dhLevel === 'admin' ||
    dhLevel === 'write' ||
    dhLevel === 'read' ||
    ((dhLevel === null || dhLevel === 'read_only_cap') && Boolean(actor.id && isUuid(actor.id)));
  const datahubRoleOnly = dhLevel === null || dhLevel === 'read_only_cap';
  return { isPlatformAdmin, permittedCategories, canReadDatahub, datahubRoleOnly };
}
export function registerProviderRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/internal/providers/widget-summary',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'ADR-012 internal files workspace widget summary provider',
        operationId: 'getInternalFilesWidgetSummary',
        body: ProviderWidgetSummaryBodySchema,
        response: {
          200: WidgetMetricDataSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireProviderToken(request, reply, config, ['platform'])) return reply;
      },
    },
    async (request, reply) => {
      const actor = await resolveProviderActor(pool, request.body);
      if (!actor) {
        return reply.code(200).send({
          kind: 'metric',
          headline: '企业文件资源',
          value: '0',
          unit: '个文件',
          delta: '暂无已授权文件',
          status: 'neutral',
          updatedAt: new Date().toISOString(),
        });
      }

      const wScope = await resolveWidgetScopeParams(pool, actor);
      const ownerCond = personalOwnerMatchSql('n', '$1', '$2');
      const memberCond = membershipActorMatchSql('m', '$1', '$2');
      const favCond = favoriteActorMatchSql('f', '$1', '$2');
      const dhCond = !wScope.canReadDatahub
        ? 'false'
        : wScope.datahubRoleOnly
          ? `EXISTS (SELECT 1 FROM fs_principal_members pm WHERE pm.user_id = $1::uuid AND pm.principal_type = 'org_role' AND pm.principal_id = 'datahub_member' AND pm.valid_to IS NULL)`
          : 'true';

      const stats = await pool.query<{ file_count: string; total_bytes: string; fav_count: string }>(
        `SELECT
           COUNT(*) FILTER (WHERE n.kind = 'file' AND n.status = 'active')::text AS file_count,
           COALESCE(SUM(n.size_bytes) FILTER (WHERE n.kind = 'file' AND n.status = 'active'), 0)::text AS total_bytes,
           (SELECT COUNT(*) FROM fs_favorites f WHERE ${favCond})::text AS fav_count
         FROM fs_nodes n
         JOIN fs_locations l ON l.id = n.location_id AND l.enabled = true
         WHERE NOT fs_hidden_by_parent(n.parent_id)
           AND l.category = ANY($3::text[])
           AND (
             (l.category = 'personal' AND ${ownerCond})
             OR (l.category <> 'personal' AND (
               $4::boolean
               OR EXISTS (
                 SELECT 1 FROM fs_space_memberships m
                 WHERE m.location_id = l.id AND ${memberCond} AND m.active = true
               )
               OR (l.category = 'datahub' AND (${dhCond}) AND NOT EXISTS (
                 WITH RECURSIVE anc AS (
                   SELECT n.id, n.parent_id, n.acl_inherit
                   UNION ALL
                   SELECT p.id, p.parent_id, p.acl_inherit FROM fs_nodes p JOIN anc ON p.id = anc.parent_id
                 ) SELECT 1 FROM anc WHERE acl_inherit = false
               ))
             ))
           )`,
        [actor.id, actor.login, wScope.permittedCategories, wScope.isPlatformAdmin]
      );

      const fileCount = Number(stats.rows[0]?.file_count ?? 0);
      const totalBytes = Number(stats.rows[0]?.total_bytes ?? 0);
      const favCount = Number(stats.rows[0]?.fav_count ?? 0);

      return reply.code(200).send({
        kind: 'metric',
        headline: '企业文件资源',
        value: String(fileCount),
        unit: '个文件',
        delta: `${formatCompactBytes(totalBytes)} · ${favCount} 项收藏`,
        status: fileCount > 0 ? 'positive' : 'neutral',
        updatedAt: new Date().toISOString(),
      });
    }
  );

  typedApp.post(
    '/api/v1/internal/providers/widget-recent-files',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'ADR-012 internal files recent-files widget provider',
        operationId: 'getInternalFilesRecentWidget',
        body: ProviderWidgetSummaryBodySchema,
        response: {
          200: WidgetFileListDataSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireProviderToken(request, reply, config, ['platform'])) return reply;
      },
    },
    async (request, reply) => {
      const actor = await resolveProviderActor(pool, request.body);
      if (!actor) {
        return reply.code(200).send({
          kind: 'file-list',
          heading: '最近文件',
          totalCount: 0,
          summary: '暂无已授权文件',
          emptyText: '暂无最近访问的文件',
          primaryAction: { appId: 'files.workspace', route: '/view/recent' },
          files: [],
          updatedAt: new Date().toISOString(),
        });
      }

      const wScope = await resolveWidgetScopeParams(pool, actor);
      const ownerCond = personalOwnerMatchSql('n', '$1', '$2');
      const memberCond = membershipActorMatchSql('m', '$1', '$2');
      const dhCond = !wScope.canReadDatahub
        ? 'false'
        : wScope.datahubRoleOnly
          ? `EXISTS (SELECT 1 FROM fs_principal_members pm WHERE pm.user_id = $1::uuid AND pm.principal_type = 'org_role' AND pm.principal_id = 'datahub_member' AND pm.valid_to IS NULL)`
          : 'true';

      const locationFilter =
        typeof request.body.config?.locationId === 'string' &&
        request.body.config.locationId.trim().length > 0
          ? request.body.config.locationId.trim()
          : null;

      const baseParams: unknown[] = [
        actor.id,
        actor.login,
        wScope.permittedCategories,
        wScope.isPlatformAdmin,
      ];
      const extraLocationCond = locationFilter
        ? (() => {
            baseParams.push(locationFilter);
            return `AND n.location_id = $${baseParams.length}`;
          })()
        : '';

      const scopeWhere = `
        n.kind = 'file'
        AND n.status = 'active'
        AND NOT fs_hidden_by_parent(n.parent_id)
        AND l.category = ANY($3::text[])
        ${extraLocationCond}
        AND (
          (l.category = 'personal' AND ${ownerCond})
          OR (l.category <> 'personal' AND (
            $4::boolean
            OR EXISTS (
              SELECT 1 FROM fs_space_memberships m
              WHERE m.location_id = l.id AND ${memberCond} AND m.active = true
            )
            OR (l.category = 'datahub' AND (${dhCond}) AND NOT EXISTS (
              WITH RECURSIVE anc AS (
                SELECT n.id, n.parent_id, n.acl_inherit
                UNION ALL
                SELECT p.id, p.parent_id, p.acl_inherit FROM fs_nodes p JOIN anc ON p.id = anc.parent_id
              ) SELECT 1 FROM anc WHERE acl_inherit = false
            ))
          ))
        )
      `;

      const [countRes, rowsRes] = await Promise.all([
        pool.query<{ total: string }>(
          `SELECT COUNT(*)::text AS total
           FROM fs_nodes n
           JOIN fs_locations l ON l.id = n.location_id AND l.enabled = true
           WHERE ${scopeWhere}`,
          baseParams
        ),
        pool.query<{
          id: string;
          location_id: string;
          location_name: string;
          name: string;
          extension: string;
          size_bytes: string;
          owner_login: string;
          owner_display_name: string | null;
          updated_at: Date;
          last_accessed_at: Date;
        }>(
          `SELECT n.id, n.location_id, l.name AS location_name, n.name, n.extension,
                  n.size_bytes::text AS size_bytes, n.owner_login,
                  ${userDisplayNameSubquerySql('n.owner_user_id', 'n.owner_login')} AS owner_display_name,
                  n.updated_at, n.last_accessed_at
           FROM fs_nodes n
           JOIN fs_locations l ON l.id = n.location_id AND l.enabled = true
           WHERE ${scopeWhere}
           ORDER BY GREATEST(n.last_accessed_at, n.updated_at) DESC
           LIMIT 6`,
          baseParams
        ),
      ]);

      const totalCount = Number(countRes.rows[0]?.total ?? 0);
      const files = rowsRes.rows.map((row) => {
        const ts =
          row.last_accessed_at.getTime() >= row.updated_at.getTime()
            ? row.last_accessed_at
            : row.updated_at;
        const modifiedLabel = ts.toISOString().slice(5, 16).replace('T', ' ');
        return {
          id: row.id,
          name: row.name.slice(0, 120),
          extension: (row.extension || '').slice(0, 16),
          locationLabel: row.location_name.slice(0, 48),
          ownerLabel: formatDisplayName(row.owner_display_name, row.owner_login).slice(0, 48),
          sizeLabel: formatCompactBytes(Number(row.size_bytes ?? 0)),
          modifiedLabel,
          action: {
            appId: 'files.workspace',
            route: `/location/${encodeURIComponent(row.location_id)}?node=${encodeURIComponent(row.id)}`,
          },
        };
      });

      return reply.code(200).send({
        kind: 'file-list',
        heading: '最近文件',
        totalCount,
        summary: totalCount > 0 ? `共 ${totalCount} 份可访问文件` : '暂无文件记录',
        emptyText: '暂无最近访问的文件',
        primaryAction: { appId: 'files.workspace', route: '/view/recent' },
        files,
        updatedAt: new Date().toISOString(),
      });
    }
  );
}
