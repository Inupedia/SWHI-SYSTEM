import type {
  FileAccessTier,
  FileGrantSourceType,
  FileGrantSubjectType,
  SpaceCategory,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { authorize } from '../../auth/authorize.js';
import type { PlatformAuthClient } from '../../auth/platform-client.js';
import { activeGrantSubjectMatchSql } from '../../auth/principals.js';
import {
  datahubMenuPermissionLevel,
  isLocationPermittedForActor,
  membershipActorMatchSql,
  ownsPersonalNode,
  ownsPersonalOrChatNode,
} from '../../auth/scope.js';
import {
  hasNoInheritedDenySql,
  inheritedSubtreeAclActionSql,
} from '../../auth/subfolder-traversal.js';
import { createFileSessionGuard, sendError } from '../../auth/session.js';
import type { FileApiConfig } from '../../config/env.js';
import { ApiErrorEnvelopeSchema, NodeIdParamsSchema } from '../../schemas.js';
import { FileNodeSourcesResponseSchema } from '../../schemas-permissions.js';
import {
  formatDisplayName,
  userDisplayNameSubquerySql,
} from './shared.js';
import {
  clearanceSqlPredicate,
  conversationLabelSql,
  grantTargetDisplaySql,
} from './shared-view.js';

interface TargetNodeMetaRow {
  id: string;
  name: string;
  kind: 'file' | 'folder';
  size_bytes: string;
  sha256: string | null;
  version: number;
  owner_user_id: string | null;
  owner_login: string;
  owner_display_name: string | null;
  status: string;
}

interface AccessibleLocationRow {
  id: string;
  location_id: string;
  location_name: string;
  location_category: SpaceCategory;
  parent_id: string | null;
  virtual_path: string;
  owner_user_id: string | null;
  owner_login: string;
  owner_display_name: string | null;
  membership: string | null;
  has_container_browse: boolean;
  updated_at: Date;
}

interface SourceGrantRow {
  id: string;
  resource_id: string;
  version_number: number | null;
  subject_type: FileGrantSubjectType;
  subject_id: string;
  subject_label: string | null;
  source_type: FileGrantSourceType;
  source_id: string;
  source_seq: string | null;
  access_tier: FileAccessTier;
  watermark: boolean;
  granted_by_user_id: string;
  granted_by_login: string;
  granted_by_display_name: string | null;
  granted_at: Date;
  expires_at: Date | null;
  conversation_title: string | null;
  conversation_kind: string | null;
  direction: 'received' | 'sent';
  node_status: string;
  node_owner_user_id: string | null;
  node_owner_login: string;
  node_location_category: SpaceCategory;
  node_membership: string | null;
}

export function registerNodeSourcesRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireReadSession = createFileSessionGuard(pool, config, platformClient);

  typedApp.get(
    '/api/v1/nodes/:id/sources',
    {
      schema: {
        tags: ['Nodes'],
        summary: 'List accessible storage locations and share/chat origins for a file (including identical deduplicated copies)',
        operationId: 'getNodeSources',
        security: [{ sessionCookie: [] }],
        params: NodeIdParamsSchema,
        response: {
          200: FileNodeSourcesResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireReadSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { id } = request.params;
      const actorRoles = Array.isArray(session.user.roles) ? session.user.roles : [];

      const decision = await authorize(
        pool,
        session.user,
        'read',
        { resourceId: id },
        { allowPinnedMetadataOnLatest: true }
      );
      if (!decision.allowed) {
        // Also allow granters to trace shares they themselves created
        const granterCheck = await pool.query<{ exists: boolean }>(
          `SELECT EXISTS (
             SELECT 1 FROM fs_grants g
             JOIN fs_nodes n ON n.id = g.resource_id AND n.status = 'active'
             WHERE g.resource_id = $1
               AND g.granted_by_user_id = $2::uuid
               AND g.revoked_at IS NULL
               AND (g.expires_at IS NULL OR g.expires_at > now())
           ) AS exists`,
          [id, session.user.id]
        );
        if (!granterCheck.rows[0]?.exists) {
          return sendError(
            reply,
            decision.reason === 'NOT_FOUND' ? 404 : 403,
            decision.reason ?? 'FORBIDDEN',
            decision.reason === 'NOT_FOUND' ? 'Resource not found' : 'Access denied',
            request.id
          );
        }
      }

      const targetRes = await pool.query<TargetNodeMetaRow>(
        `SELECT n.id, n.name, n.kind, n.size_bytes::text AS size_bytes, n.sha256, n.version,
                n.owner_user_id, n.owner_login, n.status,
                ${userDisplayNameSubquerySql('n.owner_user_id', 'n.owner_login')} AS owner_display_name
         FROM fs_nodes n
         WHERE n.id = $1`,
        [id]
      );
      const target = targetRes.rows[0];
      if (!target) {
        return sendError(reply, 404, 'NOT_FOUND', 'Resource not found', request.id);
      }

      const isPlatformAdmin = actorRoles.includes('platform_admin');
      const datahubMenuPerm = datahubMenuPermissionLevel(session.user);
      const permittedCategories = (
        ['personal', 'department', 'project', 'datahub', 'knowledge', 'chat', 'location'] as const
      ).filter((cat) => cat === 'chat' || isLocationPermittedForActor(cat, session.user));
      const hasSha256 = target.kind === 'file' && Boolean(target.sha256 && target.sha256.trim());
      const locParams: unknown[] = hasSha256
        ? [
            target.id,
            session.user.id,
            session.user.login,
            actorRoles,
            permittedCategories,
            datahubMenuPerm,
            isPlatformAdmin,
            target.sha256,
          ]
        : [
            target.id,
            session.user.id,
            session.user.login,
            actorRoles,
            permittedCategories,
            datahubMenuPerm,
            isPlatformAdmin,
          ];

      const matchIdentitySql = hasSha256 ? `(n.id = $1::uuid OR (n.kind = 'file' AND n.sha256 = $8))` : `n.id = $1::uuid`;
      const unbrokenInheritanceSql = `NOT EXISTS (
        WITH RECURSIVE inh_chain AS (
          SELECT n.id, n.parent_id, n.acl_inherit
          UNION ALL
          SELECT p.id, p.parent_id, p.acl_inherit
          FROM fs_nodes p JOIN inh_chain ON p.id = inh_chain.parent_id
        )
        SELECT 1 FROM inh_chain WHERE acl_inherit = false
      )`;
      const noInheritedBrowseDenySql = hasNoInheritedDenySql({
        nodeAlias: 'n',
        action: 'browse',
        userIdParam: '$2',
        loginParam: '$3',
        rolesParam: '$4',
      });
      const subtreeBrowseAclSql = inheritedSubtreeAclActionSql({
        nodeAlias: 'n',
        requiredAction: 'browse',
        userIdParam: '$2',
        loginParam: '$3',
        rolesParam: '$4',
      });
      const containerBrowseSql = `(
        (l.category = 'personal' AND l.category = ANY($5::text[]) AND (n.owner_user_id = $2::uuid OR (n.owner_user_id IS NULL AND n.owner_login = $3)))
        OR (l.category NOT IN ('personal', 'chat') AND l.category = ANY($5::text[]) AND (
          $7::boolean
          OR EXISTS (SELECT 1 FROM fs_space_memberships m WHERE m.location_id = l.id AND ${membershipActorMatchSql('m', '$2', '$3')} AND m.active AND m.permission = 'admin')
          OR (l.category = 'datahub' AND $6::text = 'admin')
          OR (
            ${unbrokenInheritanceSql}
            AND ${noInheritedBrowseDenySql}
            AND (
              EXISTS (SELECT 1 FROM fs_space_memberships m WHERE m.location_id = l.id AND ${membershipActorMatchSql('m', '$2', '$3')} AND m.active)
              OR l.category = 'knowledge'
              OR (l.category = 'department' AND EXISTS (
                SELECT 1 FROM fs_principal_members pm WHERE pm.user_id = $2::uuid AND pm.principal_type IN ('dept', 'dept_lead') AND pm.valid_to IS NULL
              ))
              OR (l.category = 'project' AND EXISTS (
                SELECT 1 FROM fs_principal_members pm WHERE pm.user_id = $2::uuid AND pm.principal_type = 'project_role' AND pm.valid_to IS NULL
              ))
              OR (l.category = 'datahub' AND (
                $6::text IN ('read', 'write', 'admin')
                OR ($6::text IN ('read_only_cap') AND EXISTS (
                  SELECT 1 FROM fs_principal_members pm WHERE pm.user_id = $2::uuid AND pm.principal_type = 'org_role' AND pm.principal_id = 'datahub_member' AND pm.valid_to IS NULL
                ))
                OR ($6::text IS NULL AND EXISTS (
                  SELECT 1 FROM fs_principal_members pm WHERE pm.user_id = $2::uuid AND pm.principal_type = 'org_role' AND pm.principal_id = 'datahub_member' AND pm.valid_to IS NULL
                ))
              ))
            )
          )
          OR (${subtreeBrowseAclSql})
        ))
      )`;

      const locRes = await pool.query<AccessibleLocationRow>(
        `SELECT n.id, n.location_id, l.name AS location_name, l.category AS location_category,
                n.parent_id, n.virtual_path, n.owner_user_id, n.owner_login, n.updated_at,
                ${userDisplayNameSubquerySql('n.owner_user_id', 'n.owner_login')} AS owner_display_name,
                (SELECT m.permission FROM fs_space_memberships m
                 WHERE m.location_id = l.id AND ${membershipActorMatchSql('m', '$2', '$3')} AND m.active
                 ORDER BY (m.user_id IS NOT NULL) DESC,
                          CASE m.permission WHEN 'admin' THEN 3 WHEN 'write' THEN 2 ELSE 1 END DESC
                 LIMIT 1) AS membership,
                (${containerBrowseSql}) AS has_container_browse
         FROM fs_nodes n
         JOIN fs_locations l ON l.id = n.location_id AND l.enabled
         WHERE ${matchIdentitySql}
           AND n.status = 'active'
           AND NOT fs_hidden_by_parent(n.parent_id)
           AND ${clearanceSqlPredicate('n', '$2')}
           AND (
             ${containerBrowseSql}
             OR (l.category = 'chat' AND (n.owner_user_id = $2::uuid OR (n.owner_user_id IS NULL AND n.owner_login = $3)))
             OR EXISTS (
               SELECT 1 FROM fs_grants g
               WHERE g.resource_id = n.id
                 AND g.revoked_at IS NULL
                 AND (g.expires_at IS NULL OR g.expires_at > now())
                 AND (
                   g.granted_by_user_id = $2::uuid
                   OR (
                     ${activeGrantSubjectMatchSql({
                       alias: 'g',
                       userIdParam: '$2',
                       loginParam: '$3',
                       rolesParam: '$4',
                     })}
                     AND (NOT n.no_external_share OR g.source_type NOT IN ('share', 'message'))
                   )
                 )
             )
           )
         ORDER BY (n.id = $1::uuid) DESC, n.updated_at DESC
         LIMIT 20`,
        locParams
      );

      const accessibleNodeIds = locRes.rows.map((r) => r.id);
      if (!accessibleNodeIds.includes(target.id)) {
        accessibleNodeIds.unshift(target.id);
      }

      const grantsRes = await pool.query<SourceGrantRow>(
        `SELECT g.id, g.resource_id, v.version AS version_number,
                g.subject_type, g.subject_id,
                ${grantTargetDisplaySql('g', '$2')} AS subject_label,
                g.source_type, g.source_id, g.source_seq::text AS source_seq,
                g.access_tier, g.watermark,
                g.granted_by_user_id, g.granted_by_login,
                ${userDisplayNameSubquerySql('g.granted_by_user_id', 'g.granted_by_login')} AS granted_by_display_name,
                g.granted_at, g.expires_at,
                CASE WHEN g.subject_type = 'conversation' THEN ${conversationLabelSql('g', '$2')} ELSE NULL END AS conversation_title,
                NULLIF(btrim(g.metadata->>'conversationKind'), '') AS conversation_kind,
                CASE WHEN g.granted_by_user_id = $2::uuid THEN 'sent' ELSE 'received' END AS direction,
                n.status AS node_status,
                n.owner_user_id AS node_owner_user_id,
                n.owner_login AS node_owner_login,
                l.category AS node_location_category,
                (SELECT m.permission FROM fs_space_memberships m
                 WHERE m.location_id = l.id AND ${membershipActorMatchSql('m', '$2', '$3')} AND m.active
                 ORDER BY (m.user_id IS NOT NULL) DESC,
                          CASE m.permission WHEN 'admin' THEN 3 WHEN 'write' THEN 2 ELSE 1 END DESC
                 LIMIT 1) AS node_membership
         FROM fs_grants g
         JOIN fs_nodes n ON n.id = g.resource_id AND n.status IN ('active', 'detached')
         JOIN fs_locations l ON l.id = n.location_id AND l.enabled
         LEFT JOIN fs_file_versions v ON v.id = g.version_id
         WHERE g.resource_id = ANY($1::uuid[])
           AND g.revoked_at IS NULL
           AND (g.expires_at IS NULL OR g.expires_at > now())
           AND (
             (n.status = 'active' AND g.granted_by_user_id = $2::uuid)
             OR (
               ${activeGrantSubjectMatchSql({
                 alias: 'g',
                 userIdParam: '$2',
                 loginParam: '$3',
                 rolesParam: '$4',
               })}
               AND (NOT n.no_external_share OR g.source_type NOT IN ('share', 'message'))
             )
           )
         ORDER BY g.granted_at DESC
         LIMIT 50`,
        [accessibleNodeIds, session.user.id, session.user.login, actorRoles]
      );

      const locations = locRes.rows.map((row) => {
        const canBrowseLocation =
          row.location_category === 'chat' ||
          !isLocationPermittedForActor(row.location_category, session.user)
            ? false
            : row.location_category === 'personal'
              ? ownsPersonalNode(
                  {
                    location_category: row.location_category,
                    owner_user_id: row.owner_user_id,
                    owner_login: row.owner_login,
                  },
                  session.user
                )
              : Boolean(row.has_container_browse);

        return {
          nodeId: row.id,
          locationId: row.location_id,
          locationName: row.location_name,
          locationCategory: row.location_category,
          parentId: row.parent_id,
          virtualPath: row.virtual_path,
          ownerLogin: row.owner_login,
          ownerDisplayName: formatDisplayName(row.owner_display_name, row.owner_login),
          canBrowseLocation,
          isCurrentNode: row.id === target.id,
          updatedAt: row.updated_at.toISOString(),
        };
      });

      const shares = grantsRes.rows.map((row) => {
        const isConv = row.subject_type === 'conversation';
        const conversationId = isConv ? row.subject_id : null;
        const ownsRowNode = ownsPersonalOrChatNode(
          {
            location_category: row.node_location_category,
            owner_user_id: row.node_owner_user_id,
            owner_login: row.node_owner_login,
          },
          session.user
        );
        const isNodeSpaceAdmin =
          !row.node_location_category || row.node_location_category === 'personal' || row.node_location_category === 'chat'
            ? false
            : isPlatformAdmin ||
              (isLocationPermittedForActor(row.node_location_category, session.user) &&
                (row.node_membership === 'admin' ||
                  (row.node_location_category === 'datahub' && datahubMenuPerm === 'admin')));
        const canRevoke =
          row.node_status === 'active' &&
          (row.granted_by_user_id === session.user.id ||
            ownsRowNode ||
            isNodeSpaceAdmin);

        return {
          grantId: row.id,
          nodeId: row.resource_id,
          direction: row.direction,
          sourceType: row.source_type,
          sourceId: row.source_id,
          sourceSeq: row.source_seq != null ? Number(row.source_seq) : null,
          conversationId,
          conversationTitle: row.conversation_title?.trim() || null,
          conversationKind: row.conversation_kind?.trim() || null,
          subjectType: row.subject_type,
          subjectId: row.subject_id,
          subjectLabel: formatDisplayName(row.subject_label, row.subject_id, row.subject_label || '群聊/成员'),
          grantedByUserId: row.granted_by_user_id,
          grantedByLogin: row.granted_by_login,
          grantedByDisplayName: formatDisplayName(row.granted_by_display_name, row.granted_by_login),
          accessTier: row.access_tier,
          watermark: row.watermark,
          versionNumber: row.version_number,
          grantedAt: row.granted_at.toISOString(),
          expiresAt: row.expires_at ? row.expires_at.toISOString() : null,
          canJumpToMessage: Boolean(row.source_type === 'message' && conversationId && row.source_id),
          canRevoke,
        };
      });

      return reply.code(200).send({
        node: {
          id: target.id,
          name: target.name,
          kind: target.kind,
          sizeBytes: Number(target.size_bytes ?? 0),
          sha256: target.sha256,
          version: target.version,
          ownerLogin: target.owner_login,
          ownerDisplayName: formatDisplayName(target.owner_display_name, target.owner_login),
        },
        locations,
        shares,
      });
    }
  );
}
