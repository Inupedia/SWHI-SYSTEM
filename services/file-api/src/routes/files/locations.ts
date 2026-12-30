import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../../auth/platform-client.js';
import {
  datahubMenuPermissionLevel,
  isLocationPermittedForActor,
  membershipActorMatchSql,
  personalOwnerMatchSql,
  resolveLocationPermission,
} from '../../auth/scope.js';
import { spaceHasSubtreeBrowseAclSql } from '../../auth/subfolder-traversal.js';
import { createFileSessionGuard, sendError } from '../../auth/session.js';
import type { FileApiConfig } from '../../config/env.js';
import {
  ApiErrorEnvelopeSchema,
  LocationIdParamsSchema,
  StorageLocationsResponseSchema,
  SyncLocationResponseSchema,
} from '../../schemas.js';
import { storageHealth } from '../../storage/health.js';
import { enqueueMountScan, type MountScanStatus } from '../../storage/mount-jobs.js';
import { getMountAdapter, type FileRouteAdapters } from '../../storage/registry.js';
import type { RemoteStorageService } from '../../storage/remote/remote-service.js';

export function registerLocationRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  adapters: FileRouteAdapters,
  remoteStorage?: RemoteStorageService
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireReadSession = createFileSessionGuard(pool, config, platformClient);
  const requireMutationSession = createFileSessionGuard(pool, config, platformClient, {
    requireTrustedOrigin: true,
  });

  // 1. List all authorized Enterprise Spaces & Storage Locations
  typedApp.get(
    '/api/v1/locations',
    {
      schema: {
        tags: ['Locations'],
        summary: 'List all authorized enterprise storage spaces and remote NAS locations',
        operationId: 'listLocations',
        security: [{ sessionCookie: [] }],
        response: {
          200: StorageLocationsResponseSchema,
          401: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireReadSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;

      const actorRoles = Array.isArray(session.user.roles) ? session.user.roles : [];
      const isPlatformAdmin = actorRoles.includes('platform_admin');
      const datahubMenuPerm = datahubMenuPermissionLevel(session.user);
      const subtreeAclExistsSql = spaceHasSubtreeBrowseAclSql({
        locationAlias: 'l',
        userIdParam: '$1',
        loginParam: '$2',
        rolesParam: '$3',
      });

      const rows = await pool.query<{
        id: string;
        name: string;
        category: 'personal' | 'department' | 'project' | 'datahub' | 'knowledge' | 'chat' | 'location';
        mode: 'managed' | 'external_ro' | 'local_browser';
        read_only: boolean;
        adapter_kind: string;
        description: string;
        item_count: string | null;
        used_bytes: string | null;
        can_create: boolean;
        is_traverse_only: boolean;
        last_indexed_at: Date | null;
        scan: MountScanStatus | null;
      }>(
        `SELECT l.id, l.name, l.category, l.mode, l.read_only, l.adapter_kind, l.description,
                GREATEST(
                  (SELECT max(s.completed_at) FROM fs_mount_scans s WHERE s.location_id = l.id AND s.phase = 'complete'),
                  (SELECT max(a.created_at) FROM fs_audit_events a WHERE a.action = 'files.mount.sync'
                     AND a.target_id = l.id AND a.outcome = 'success' AND a.metadata->>'complete' = 'true')
                ) AS last_indexed_at,
                (SELECT jsonb_build_object('phase', s.phase, 'scanned', s.scanned, 'indexed', s.indexed,
                          'missing', s.missing, 'errorCode', s.error_code)
                 FROM fs_mount_scans s WHERE s.location_id = l.id ORDER BY s.created_at DESC LIMIT 1) AS scan,
                (NOT l.read_only AND (
                   l.category = 'personal'
                   OR $4::boolean
                   OR EXISTS (
                     SELECT 1 FROM fs_space_memberships m WHERE m.location_id = l.id
                       AND ${membershipActorMatchSql('m', '$1', '$2')}
                       AND m.active AND m.permission IN ('write', 'admin')
                   )
                   OR (l.category = 'datahub' AND (
                     $5::text IN ('write', 'admin')
                     OR ($5::text IS NULL AND EXISTS (
                       SELECT 1 FROM fs_principal_members pm
                       WHERE pm.user_id = $1::uuid AND pm.principal_type = 'org_role' AND pm.principal_id = 'datahub_member' AND pm.valid_to IS NULL
                     ))
                   ))
                )) AS can_create,
                NOT (
                  l.category IN ('personal', 'knowledge')
                  OR $4::boolean
                  OR EXISTS (
                    SELECT 1 FROM fs_space_memberships m
                    WHERE m.location_id = l.id AND ${membershipActorMatchSql('m', '$1', '$2')} AND m.active = true
                  )
                  OR (l.category = 'datahub' AND (
                    $5::text IN ('read', 'write', 'admin')
                    OR ($5::text IS NULL AND EXISTS (
                      SELECT 1 FROM fs_principal_members pm
                      WHERE pm.user_id = $1::uuid AND pm.principal_type = 'org_role' AND pm.principal_id = 'datahub_member' AND pm.valid_to IS NULL
                    ))
                    OR ($5::text = 'read_only_cap' AND EXISTS (
                      SELECT 1 FROM fs_principal_members pm
                      WHERE pm.user_id = $1::uuid AND pm.principal_type = 'org_role' AND pm.principal_id = 'datahub_member' AND pm.valid_to IS NULL
                    ))
                  ))
                  OR (l.category = 'department' AND EXISTS (
                    SELECT 1 FROM fs_principal_members pm
                    WHERE pm.user_id = $1::uuid AND pm.principal_type IN ('dept', 'dept_lead') AND pm.valid_to IS NULL
                  ))
                  OR (l.category = 'project' AND EXISTS (
                    SELECT 1 FROM fs_principal_members pm
                    WHERE pm.user_id = $1::uuid AND pm.principal_type = 'project_role' AND pm.valid_to IS NULL
                  ))
                ) AS is_traverse_only,
                (
                  SELECT COUNT(*) FROM fs_nodes n
                  WHERE n.location_id = l.id AND n.kind = 'file' AND n.status = 'active'
                    AND NOT fs_hidden_by_parent(n.parent_id)
                    AND (l.category <> 'personal' OR ${personalOwnerMatchSql('n', '$1', '$2')})
                )::text AS item_count,
                (
                  SELECT COALESCE(SUM(n.size_bytes), 0) FROM fs_nodes n
                  WHERE n.location_id = l.id AND n.kind = 'file' AND n.status = 'active'
                    AND NOT fs_hidden_by_parent(n.parent_id)
                    AND (l.category <> 'personal' OR ${personalOwnerMatchSql('n', '$1', '$2')})
                )::text AS used_bytes
         FROM fs_locations l
         WHERE l.enabled = true
           AND l.category <> 'chat'
           AND (
             l.category IN ('personal', 'knowledge')
             OR $4::boolean
             OR EXISTS (
               SELECT 1 FROM fs_space_memberships m
               WHERE m.location_id = l.id AND ${membershipActorMatchSql('m', '$1', '$2')} AND m.active = true
             )
             OR (l.category = 'datahub' AND (
               $5::text IN ('read', 'write', 'admin')
               OR ($5::text IS NULL AND EXISTS (
                 SELECT 1 FROM fs_principal_members pm
                 WHERE pm.user_id = $1::uuid AND pm.principal_type = 'org_role' AND pm.principal_id = 'datahub_member' AND pm.valid_to IS NULL
               ))
               OR ($5::text = 'read_only_cap' AND EXISTS (
                 SELECT 1 FROM fs_principal_members pm
                 WHERE pm.user_id = $1::uuid AND pm.principal_type = 'org_role' AND pm.principal_id = 'datahub_member' AND pm.valid_to IS NULL
               ))
             ))
             OR (l.category = 'department' AND EXISTS (
               SELECT 1 FROM fs_principal_members pm
               WHERE pm.user_id = $1::uuid AND pm.principal_type IN ('dept', 'dept_lead') AND pm.valid_to IS NULL
             ))
             OR (l.category = 'project' AND EXISTS (
               SELECT 1 FROM fs_principal_members pm
               WHERE pm.user_id = $1::uuid AND pm.principal_type = 'project_role' AND pm.valid_to IS NULL
             ))
             OR (${subtreeAclExistsSql})
           )
         ORDER BY l.sort_order ASC, l.name ASC`,
        [session.user.id, session.user.login, actorRoles, isPlatformAdmin, datahubMenuPerm]
      );

      const permittedRows = rows.rows.filter((r) =>
        isLocationPermittedForActor(r.category, session.user)
      );

      const locations = await Promise.all(
        permittedRows.map(async (r) => ({
          id: r.id,
          name: r.name,
          category: r.category,
          mode: r.mode,
          readOnly: r.read_only,
          canCreate: r.can_create,
          ...(await storageHealth(
            r.adapter_kind === 'managed_posix' ? adapters.managed : getMountAdapter(adapters, r.id)
          )),
          lastIndexedAt: r.last_indexed_at?.toISOString() ?? null,
          scan: r.scan ?? undefined,
          description: r.description,
          ...(r.is_traverse_only
            ? {}
            : {
                itemCount: Number(r.item_count ?? 0),
                usedBytes: Number(r.used_bytes ?? 0),
              }),
        }))
      );

      const remoteLocations =
        remoteStorage && isLocationPermittedForActor('location', session.user)
          ? await remoteStorage.listStorageLocations(session)
          : [];
      return reply.code(200).send({ locations: [...locations, ...remoteLocations] });
    }
  );

  // 2. Refresh / rescan external NAS mount to detect new or moved/missing files
  typedApp.post(
    '/api/v1/locations/:locationId/sync',
    {
      schema: {
        tags: ['Locations'],
        summary: 'Enqueue an asynchronous rescan job for an external read-only mount',
        operationId: 'syncExternalLocation',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: LocationIdParamsSchema,
        response: {
          202: SyncLocationResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;

      const { locationId } = request.params;
      const { location, permission } = await resolveLocationPermission(pool, session.user, locationId);
      if (!location) {
        return sendError(reply, 404, 'LOCATION_NOT_FOUND', 'Storage location not found', request.id);
      }
      if (permission === 'none') {
        return sendError(reply, 403, 'FORBIDDEN', 'No access to storage location', request.id);
      }
      if (location.adapterKind !== 'mounted_dir_ro') {
        return sendError(reply, 400, 'NOT_EXTERNAL_MOUNT', 'Only external mounts require rescanning', request.id);
      }

      const adapter = getMountAdapter(adapters, location.id);
      if (!adapter) {
        return sendError(reply, 503, 'MOUNT_UNAVAILABLE', 'External mount is not configured', request.id);
      }
      await enqueueMountScan(pool, location.id);
      await pool.query(
        `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id)
         VALUES ($1, $2, 'files.mount.scan.request', 'location', $3, 'success', $4)`,
        [session.user.id, session.user.login, location.id, request.id]
      );
      return reply.code(202).send({ accepted: true });
    }
  );
}
