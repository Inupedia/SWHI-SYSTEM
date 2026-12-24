import type { FileSharedUserFacet } from '@swhi/system-contracts';
import type { FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import type { z } from 'zod';
import { activeGrantSubjectMatchSql } from '../../auth/principals.js';
import { favoriteActorMatchSql } from '../../auth/scope.js';
import type { AuthenticatedFileSession } from '../../auth/session.js';
import type { FileApiConfig } from '../../config/env.js';
import type { NodesQuerySchema } from '../../schemas.js';
import {
  formatDisplayName,
  mapFileNode,
  nodeAuthorityColumns,
  resolveListingPage,
  userDisplayNameSubquerySql,
  type RawNodeRow,
} from './shared.js';

export function clearanceSqlPredicate(nodeAlias: string, userIdParam: string): string {
  return `(CASE ${nodeAlias}.sensitivity_level WHEN 'controlled' THEN 2 WHEN 'internal' THEN 1 ELSE 0 END)
    <= (CASE COALESCE((SELECT u.clearance_level FROM fs_platform_users u WHERE u.platform_user_id = ${userIdParam}::text LIMIT 1), 'controlled')
          WHEN 'controlled' THEN 2 WHEN 'internal' THEN 1 ELSE 0 END)`;
}

export function conversationLabelSql(grantAlias: string, viewerUserIdParam: string): string {
  return `CASE
    WHEN ${grantAlias}.metadata->>'conversationKind' = 'direct' THEN COALESCE(
      (SELECT ${userDisplayNameSubquerySql('pm.user_id', 'u2.user_login')}
       FROM fs_principal_members pm
       LEFT JOIN fs_platform_users u2 ON u2.platform_user_id = pm.user_id::text
       WHERE pm.principal_type = 'conversation'
         AND pm.principal_id = ${grantAlias}.subject_id
         AND pm.user_id <> ${viewerUserIdParam}::uuid
       ORDER BY (pm.valid_to IS NULL) DESC, pm.updated_at DESC
       LIMIT 1),
      NULLIF(btrim(${grantAlias}.metadata->>'conversationTitle'), ''),
      '私聊会话'
    )
    ELSE COALESCE(NULLIF(btrim(${grantAlias}.metadata->>'conversationTitle'), ''), '群聊会话')
  END`;
}

export function grantTargetDisplaySql(grantAlias: string, viewerUserIdParam: string): string {
  return `CASE
    WHEN ${grantAlias}.subject_type = 'user' THEN ${userDisplayNameSubquerySql(
      `CASE WHEN ${grantAlias}.subject_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN ${grantAlias}.subject_id::uuid ELSE NULL END`,
      `COALESCE(${grantAlias}.metadata->>'sharedWithLogin', ${grantAlias}.subject_id)`
    )}
    WHEN ${grantAlias}.subject_type = 'conversation' THEN ${conversationLabelSql(grantAlias, viewerUserIdParam)}
    WHEN ${grantAlias}.subject_type IN ('dept', 'dept_lead') THEN COALESCE(
      (SELECT d.name FROM fs_departments d WHERE d.dept_id = ${grantAlias}.subject_id LIMIT 1),
      ${grantAlias}.subject_id
    )
    WHEN ${grantAlias}.subject_type = 'project_role' THEN COALESCE(
      (SELECT ps.project_name FROM fs_project_spaces ps WHERE ps.project_id = split_part(${grantAlias}.subject_id, '#', 1) LIMIT 1),
      ${grantAlias}.subject_id
    )
    ELSE ${grantAlias}.subject_id
  END`;
}

function buildRawGrantsCteSql(): string {
  return `raw_grants AS (
    SELECT
      g0.id AS grant_id,
      g0.resource_id,
      g0.version_id,
      g0.subject_type,
      g0.subject_id,
      g0.source_type,
      g0.source_id,
      g0.access_tier,
      g0.watermark,
      g0.granted_by_user_id,
      g0.granted_by_login,
      g0.granted_at,
      g0.metadata,
      n.id AS node_id,
      n.name AS node_name,
      n.owner_user_id,
      n.owner_login,
      CASE
        WHEN n.kind = 'file'
          AND COALESCE(pv.sha256, n.sha256) IS NOT NULL
          AND btrim(COALESCE(pv.sha256, n.sha256)) <> ''
        THEN 'sha256:' || COALESCE(pv.sha256, n.sha256)
        ELSE 'node:' || n.id::text
      END AS dedup_key,
      CASE
        WHEN g0.granted_by_user_id = $1::uuid THEN 'sent'
        ELSE 'received'
      END AS grant_direction,
      ${userDisplayNameSubquerySql('g0.granted_by_user_id', 'g0.granted_by_login')} AS granted_by_display_name,
      ${userDisplayNameSubquerySql('n.owner_user_id', 'n.owner_login')} AS owner_display_name,
      ${grantTargetDisplaySql('g0', '$1')} AS target_display_label,
      CASE WHEN g0.subject_type = 'user' THEN g0.subject_id ELSE NULL END AS target_user_id,
      CASE
        WHEN g0.subject_type = 'user' THEN COALESCE(
          (SELECT u.user_login FROM fs_platform_users u WHERE u.platform_user_id = g0.subject_id LIMIT 1),
          g0.metadata->>'sharedWithLogin',
          g0.subject_id
        )
        ELSE NULL
      END AS target_user_login
    FROM fs_grants g0
    JOIN fs_nodes n ON n.id = g0.resource_id AND n.status IN ('active', 'detached')
    JOIN fs_locations l ON l.id = n.location_id AND l.enabled
    LEFT JOIN fs_file_versions pv ON pv.id = g0.version_id
    WHERE g0.revoked_at IS NULL
      AND (g0.expires_at IS NULL OR g0.expires_at > now())
      AND NOT fs_hidden_by_parent(n.parent_id)
      AND ${clearanceSqlPredicate('n', '$1')}
      AND (
        (n.status = 'active' AND g0.granted_by_user_id = $1::uuid)
        OR (
          ${activeGrantSubjectMatchSql({
            alias: 'g0',
            userIdParam: '$1',
            loginParam: '$2',
            rolesParam: '$3',
          })}
          AND (NOT n.no_external_share OR g0.source_type NOT IN ('share', 'message'))
        )
      )
  )`;
}

function escapeLikePattern(value: string): string {
  return `%${value.replace(/[\\%_]/g, '\\$&')}%`;
}

export async function handleSharedSmartView(params: {
  pool: Pool;
  config: FileApiConfig;
  session: AuthenticatedFileSession;
  query: z.infer<typeof NodesQuerySchema>;
  searchPattern?: string;
  orderSql: string;
  reply: FastifyReply;
}): Promise<FastifyReply> {
  const { pool, config, session, query: q, searchPattern, orderSql, reply } = params;
  const login = session.user.login;
  const actorRoles = Array.isArray(session.user.roles) ? session.user.roles : [];

  const baseParams: unknown[] = [session.user.id, login, actorRoles];
  const baseFilters: string[] = [];
  if (q.sourceType) {
    baseParams.push(q.sourceType);
    baseFilters.push(`rg.source_type = $${baseParams.length}`);
  }
  if (q.shareDirection === 'received') {
    baseFilters.push(`rg.grant_direction = 'received'`);
  } else if (q.shareDirection === 'sent') {
    baseFilters.push(`rg.grant_direction = 'sent'`);
  }
  const facetWhere = baseFilters.length > 0 ? `WHERE ${baseFilters.join(' AND ')}` : '';

  const sqlParams: unknown[] = [...baseParams];
  const scopedFilters: string[] = [...baseFilters];
  const shareUserTerm = q.shareUser?.trim();
  if (shareUserTerm) {
    sqlParams.push(shareUserTerm);
    const exactParam = `$${sqlParams.length}`;
    sqlParams.push(escapeLikePattern(shareUserTerm));
    const likeParam = `$${sqlParams.length}`;
    scopedFilters.push(`(
      rg.granted_by_user_id::text = ${exactParam}
      OR lower(rg.granted_by_login) = lower(${exactParam})
      OR rg.granted_by_display_name ILIKE ${likeParam}
      OR rg.target_user_id = ${exactParam}
      OR lower(COALESCE(rg.target_user_login, '')) = lower(${exactParam})
      OR rg.target_display_label ILIKE ${likeParam}
      OR rg.owner_user_id::text = ${exactParam}
      OR lower(rg.owner_login) = lower(${exactParam})
      OR rg.owner_display_name ILIKE ${likeParam}
    )`);
  }
  if (searchPattern) {
    sqlParams.push(searchPattern);
    const s = `$${sqlParams.length}`;
    scopedFilters.push(
      `(rg.node_name ILIKE ${s} OR rg.granted_by_display_name ILIKE ${s} OR rg.owner_display_name ILIKE ${s} OR rg.target_display_label ILIKE ${s})`
    );
  }
  const scopedWhere = scopedFilters.length > 0 ? `WHERE ${scopedFilters.join(' AND ')}` : '';
  const rawGrantsCte = buildRawGrantsCteSql();

  const sharedFrom = `FROM (
    WITH ${rawGrantsCte},
    scoped_grants AS (
      SELECT rg.* FROM raw_grants rg ${scopedWhere}
    ),
    group_stats AS (
      SELECT
        sg.dedup_key,
        COUNT(DISTINCT sg.grant_id)::int AS share_source_count,
        BOOL_OR(sg.grant_direction = 'received') AS has_received,
        BOOL_OR(sg.grant_direction = 'sent') AS has_sent,
        MAX(sg.granted_at) AS latest_granted_at
      FROM scoped_grants sg
      GROUP BY sg.dedup_key
    ),
    latest_received AS (
      SELECT DISTINCT ON (sg.dedup_key)
        sg.dedup_key,
        sg.granted_by_login AS received_by_login,
        sg.granted_by_display_name AS received_by_display_name
      FROM scoped_grants sg
      WHERE sg.grant_direction = 'received'
      ORDER BY sg.dedup_key, sg.granted_at DESC, sg.grant_id DESC
    ),
    latest_sent AS (
      SELECT DISTINCT ON (sg.dedup_key)
        sg.dedup_key,
        sg.target_display_label AS sent_target_label
      FROM scoped_grants sg
      WHERE sg.grant_direction = 'sent'
      ORDER BY sg.dedup_key, sg.granted_at DESC, sg.grant_id DESC
    ),
    representative AS (
      SELECT DISTINCT ON (sg.dedup_key) sg.*
      FROM scoped_grants sg
      ORDER BY
        sg.dedup_key,
        (sg.owner_user_id = $1::uuid) DESC,
        CASE sg.access_tier
          WHEN 'full' THEN 4
          WHEN 'download_watermarked' THEN 3
          WHEN 'preview_only' THEN 2
          ELSE 1
        END DESC,
        sg.granted_at DESC,
        sg.grant_id DESC
    )
    SELECT
      rep.resource_id,
      rep.version_id,
      rep.source_type,
      rep.source_id,
      rep.access_tier,
      rep.watermark,
      COALESCE(lr.received_by_login, rep.granted_by_login) AS shared_by_login,
      COALESCE(lr.received_by_display_name, rep.granted_by_display_name) AS shared_by_display_name,
      CASE
        WHEN gs.has_received AND gs.has_sent THEN 'both'
        WHEN gs.has_sent THEN 'sent'
        ELSE 'received'
      END AS share_direction,
      gs.share_source_count,
      COALESCE(ls.sent_target_label, rep.target_display_label) AS share_target_label,
      gs.latest_granted_at AS granted_at
    FROM representative rep
    JOIN group_stats gs ON gs.dedup_key = rep.dedup_key
    LEFT JOIN latest_received lr ON lr.dedup_key = rep.dedup_key
    LEFT JOIN latest_sent ls ON ls.dedup_key = rep.dedup_key
  ) g
  JOIN fs_nodes n ON n.id = g.resource_id AND n.status IN ('active', 'detached')
  JOIN fs_locations l ON l.id = n.location_id AND l.enabled
  LEFT JOIN fs_file_versions pv ON pv.id = g.version_id`;

  const order = q.sort ? orderSql : 'g.granted_at DESC';

  const [countRes, facetRes, position] = await Promise.all([
    pool.query<{ total: string }>(`SELECT COUNT(*)::text AS total ${sharedFrom}`, sqlParams),
    pool.query<{ user_id: string; user_login: string; display_name: string | null; file_count: string }>(
      `WITH ${rawGrantsCte},
       facet_scope AS (
         SELECT rg.* FROM raw_grants rg ${facetWhere}
       ),
       involved_people AS (
         SELECT
           fs.dedup_key,
           fs.granted_by_user_id::text AS user_id,
           fs.granted_by_login AS user_login,
           fs.granted_by_display_name AS display_name
         FROM facet_scope fs
         UNION ALL
         SELECT
           fs.dedup_key,
           fs.target_user_id AS user_id,
           COALESCE(fs.target_user_login, fs.target_user_id) AS user_login,
           fs.target_display_label AS display_name
         FROM facet_scope fs
         WHERE fs.grant_direction = 'sent' AND fs.target_user_id IS NOT NULL
       )
       SELECT
         user_id,
         MAX(user_login) AS user_login,
         MAX(display_name) AS display_name,
         COUNT(DISTINCT dedup_key)::text AS file_count
       FROM involved_people
       WHERE user_id IS NOT NULL AND btrim(user_id) <> ''
       GROUP BY user_id
       ORDER BY COUNT(DISTINCT dedup_key) DESC, MAX(display_name) ASC
       LIMIT 50`,
      baseParams
    ),
    resolveListingPage(pool, q, sharedFrom, order, sqlParams),
  ]);

  const listParams = [...sqlParams, q.pageSize, (position.page - 1) * q.pageSize];
  const rows = await pool.query<RawNodeRow>(
    `SELECT n.*,
            COALESCE(pv.version, n.version) AS version,
            COALESCE(pv.size_bytes::text, n.size_bytes::text) AS size_bytes,
            COALESCE(pv.mime_type, n.mime_type) AS mime_type,
            COALESCE(pv.sha256, n.sha256) AS sha256,
            COALESCE(pv.etag, n.etag) AS etag,
            ${nodeAuthorityColumns('$1', '$2')},
            EXISTS (SELECT 1 FROM fs_favorites f WHERE ${favoriteActorMatchSql('f', '$1', '$2')} AND f.node_id = n.id) AS is_favorite,
            g.shared_by_login,
            g.shared_by_display_name,
            g.share_direction,
            g.share_source_count,
            g.share_target_label,
            'read'::text AS share_permission,
            g.source_type AS grant_source_type,
            g.source_id AS grant_source_id,
            g.version_id AS pinned_version_id,
            g.access_tier AS grant_access_tier,
            g.watermark AS grant_watermark
     ${sharedFrom}
     ORDER BY ${order}, n.id
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  const userFacets: FileSharedUserFacet[] = facetRes.rows.map((r) => ({
    id: r.user_id,
    login: r.user_login ?? '',
    displayName:
      r.user_id === session.user.id
        ? `${formatDisplayName(r.display_name, r.user_login)}（我）`
        : formatDisplayName(r.display_name, r.user_login),
    count: Math.max(1, Number(r.file_count ?? 1)),
  }));

  return reply.code(200).send({
    items: rows.rows.map((r) => mapFileNode(r, config.appId, session.user)),
    breadcrumbs: [{ id: null, name: '共享' }],
    total: Number(countRes.rows[0]?.total ?? 0),
    canCreate: false,
    ...position,
    pageSize: q.pageSize,
    nextCursor: null,
    facets: {
      users: userFacets,
    },
  });
}
