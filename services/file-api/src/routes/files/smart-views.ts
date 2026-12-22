import type { FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import type { z } from 'zod';
import { activeGrantSubjectMatchSql } from '../../auth/principals.js';
import {
  favoriteActorMatchSql,
  membershipActorMatchSql,
  personalOwnerMatchSql,
} from '../../auth/scope.js';
import { sendError, type AuthenticatedFileSession } from '../../auth/session.js';
import type { FileApiConfig } from '../../config/env.js';
import type { NodesQuerySchema } from '../../schemas.js';
import {
  mapFileNode,
  nodeAuthorityColumns,
  resolveListingPage,
  type RawNodeRow,
} from './shared.js';

function clearanceSqlPredicate(nodeAlias: string, userIdParam: string): string {
  return `(CASE ${nodeAlias}.sensitivity_level WHEN 'controlled' THEN 2 WHEN 'internal' THEN 1 ELSE 0 END)
    <= (CASE COALESCE((SELECT u.clearance_level FROM fs_platform_users u WHERE u.platform_user_id = ${userIdParam}::text LIMIT 1), 'controlled')
          WHEN 'controlled' THEN 2 WHEN 'internal' THEN 1 ELSE 0 END)`;
}

export async function handleSmartViewListing(params: {
  pool: Pool;
  config: FileApiConfig;
  session: AuthenticatedFileSession;
  query: z.infer<typeof NodesQuerySchema>;
  searchTerm?: string;
  searchPattern?: string;
  orderSql: string;
  requestId: string;
  reply: FastifyReply;
}): Promise<FastifyReply | void> {
  const {
    pool,
    config,
    session,
    query: q,
    searchTerm,
    searchPattern,
    orderSql,
    requestId,
    reply,
  } = params;
  const login = session.user.login;

  if (q.cursor !== undefined) {
    return sendError(reply, 400, 'VALIDATION_ERROR', `Invalid cursor for ${q.view} view`, requestId);
  }

  if (q.view === 'search') {
    const sqlParams: unknown[] = [session.user.id, login];
    const conditions = [
      "n.status = 'active'",
      'NOT fs_hidden_by_parent(n.parent_id)',
      clearanceSqlPredicate('n', '$1'),
      `((l.category = 'personal' AND ${personalOwnerMatchSql('n', '$1', '$2')})
         OR (l.category NOT IN ('personal', 'chat') AND (
           EXISTS (
             SELECT 1 FROM fs_space_memberships m
             WHERE m.location_id = l.id AND ${membershipActorMatchSql('m', '$1', '$2')} AND m.active
           )
           OR l.category = 'knowledge'
           OR (l.category = 'department' AND EXISTS (
             SELECT 1 FROM fs_principal_members pm
             WHERE pm.user_id = $1::uuid AND pm.principal_type IN ('dept', 'dept_lead') AND pm.valid_to IS NULL
           ))
           OR (l.category = 'project' AND EXISTS (
             SELECT 1 FROM fs_principal_members pm
             WHERE pm.user_id = $1::uuid AND pm.principal_type = 'project_role' AND pm.valid_to IS NULL
           ))
         ))
         OR EXISTS (
           SELECT 1 FROM fs_grants g
           WHERE g.resource_id = n.id
             AND ${activeGrantSubjectMatchSql({ alias: 'g', userIdParam: '$1', loginParam: '$2' })}
         ))`,
    ];

    const addFilter = (value: unknown, condition: (parameter: string) => string) => {
      if (value === undefined || value === '') return;
      sqlParams.push(value);
      conditions.push(condition(`$${sqlParams.length}`));
    };

    addFilter(searchPattern, (id) => `(n.name ILIKE ${id} OR n.virtual_path ILIKE ${id})`);
    addFilter(q.locationId, (id) => `n.location_id = ${id}`);
    addFilter(q.extension?.toLowerCase(), (id) => `n.extension = ${id}`);
    addFilter(q.kind, (id) => `n.kind = ${id}`);
    addFilter(q.modifiedFrom, (id) => `n.updated_at >= ${id}::date`);
    addFilter(q.modifiedTo, (id) => `n.updated_at < ${id}::date + interval '1 day'`);
    addFilter(q.minSize, (id) => `n.kind = 'file' AND n.size_bytes >= ${id}`);
    addFilter(q.maxSize, (id) => `n.kind = 'file' AND n.size_bytes <= ${id}`);
    addFilter(q.owner?.toLowerCase(), (id) => `lower(n.owner_login) = ${id}`);
    addFilter(
      q.tag?.toLowerCase(),
      (id) => `EXISTS (SELECT 1 FROM fs_node_tags t WHERE t.node_id = n.id AND t.normalized_name = ${id})`
    );

    const relevance = q.sort === 'relevance' ? searchTerm : undefined;
    const orderedParams = relevance ? [...sqlParams, relevance] : sqlParams;
    const order = relevance ? `similarity(n.name, $${orderedParams.length}) DESC, n.name ASC` : orderSql;
    const filtered = `FROM fs_nodes n JOIN fs_locations l ON l.id = n.location_id AND l.enabled
      WHERE ${conditions.join(' AND ')}`;
    const position = await resolveListingPage(pool, q, filtered, order, orderedParams);
    const results = await pool.query<RawNodeRow>(
      `SELECT n.*, ${nodeAuthorityColumns('$1', '$2')},
              EXISTS (SELECT 1 FROM fs_favorites f WHERE ${favoriteActorMatchSql('f', '$1', '$2')} AND f.node_id = n.id) AS is_favorite
       ${filtered} ORDER BY ${order}, n.id LIMIT $${orderedParams.length + 1} OFFSET $${orderedParams.length + 2}`,
      [...orderedParams, q.pageSize, (position.page - 1) * q.pageSize]
    );
    const count = await pool.query<{ total: string }>(`SELECT count(*)::text AS total ${filtered}`, sqlParams);
    return reply.code(200).send({
      items: results.rows.map((row) => mapFileNode(row, config.appId, session.user)),
      total: Number(count.rows[0]?.total ?? 0),
      breadcrumbs: [{ id: null, name: '搜索结果' }],
      canCreate: false,
      ...position,
      pageSize: q.pageSize,
      nextCursor: null,
    });
  }

  // Smart view: Unified "与我共享" (share + message chat attachments + submission/review/delivery grants)
  if (q.view === 'shared') {
    const actorRoles = Array.isArray(session.user.roles) ? session.user.roles : [];
    const sqlParams: unknown[] = [session.user.id, login, actorRoles];
    const extraFilters: string[] = [];
    if (q.sourceType) {
      sqlParams.push(q.sourceType);
      extraFilters.push(`g.source_type = $${sqlParams.length}`);
    }
    if (searchPattern) {
      sqlParams.push(searchPattern);
      extraFilters.push(`n.name ILIKE $${sqlParams.length}`);
    }
    const extraSql = extraFilters.length > 0 ? ` AND ${extraFilters.join(' AND ')}` : '';
    const order = q.sort ? orderSql : 'g.granted_at DESC';

    const sharedNodes = `FROM (
         SELECT DISTINCT ON (g0.resource_id) g0.*
         FROM fs_grants g0
         WHERE ${activeGrantSubjectMatchSql({
           alias: 'g0',
           userIdParam: '$1',
           loginParam: '$2',
           rolesParam: '$3',
         })}
         ORDER BY g0.resource_id, g0.granted_at DESC
       ) g
       JOIN fs_nodes n ON n.id = g.resource_id AND n.status = 'active'
       JOIN fs_locations l ON l.id = n.location_id AND l.enabled
       LEFT JOIN fs_file_versions pv ON pv.id = g.version_id
       WHERE NOT fs_hidden_by_parent(n.parent_id)
         AND ${clearanceSqlPredicate('n', '$1')}
         AND (
           NOT n.no_external_share
           OR g.source_type NOT IN ('share', 'message')
         )${extraSql}`;

    const countRes = await pool.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total ${sharedNodes}`,
      sqlParams
    );
    const position = await resolveListingPage(pool, q, sharedNodes, order, sqlParams);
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
              g.granted_by_login AS shared_by_login,
              'read'::text AS share_permission,
              g.source_type AS grant_source_type,
              g.source_id AS grant_source_id,
              g.version_id AS pinned_version_id,
              g.access_tier AS grant_access_tier,
              g.watermark AS grant_watermark
       ${sharedNodes}
       ORDER BY ${order}, n.id
       LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams
    );
    return reply.code(200).send({
      items: rows.rows.map((r) => mapFileNode(r, config.appId, session.user)),
      breadcrumbs: [{ id: null, name: '与我共享' }],
      total: Number(countRes.rows[0]?.total ?? 0),
      canCreate: false,
      ...position,
      pageSize: q.pageSize,
      nextCursor: null,
    });
  }

  // Smart views: recent / favorites / trash
  const sqlParams: unknown[] = [session.user.id, login];
  const allowedMemberships = q.view === 'trash' ? "AND m.permission IN ('write', 'admin')" : '';
  const accessSql = `(
    (l.category = 'personal' AND ${personalOwnerMatchSql('n', '$1', '$2')})
    OR (l.category NOT IN ('personal', 'chat') AND (
      EXISTS (SELECT 1 FROM fs_space_memberships m WHERE m.location_id = l.id AND ${membershipActorMatchSql('m', '$1', '$2')} AND m.active = true ${allowedMemberships})
      ${q.view !== 'trash' ? "OR l.category = 'knowledge'" : ''}
    ))
  )`;
  const conditions: string[] = [
    accessSql,
    'NOT fs_hidden_by_parent(n.parent_id)',
    clearanceSqlPredicate('n', '$1'),
  ];

  conditions.push(q.view === 'trash' ? `n.status = 'trashed'` : `n.status = 'active'`);
  if (q.view === 'recent') {
    conditions.push(`r.user_id = $1::uuid`);
    conditions[0] = `(${accessSql} OR EXISTS (
      SELECT 1 FROM fs_grants g
      WHERE g.resource_id = n.id
        AND ${activeGrantSubjectMatchSql({ alias: 'g', userIdParam: '$1', loginParam: '$2' })}
    ))`;
  }
  if (q.view === 'favorites') {
    conditions.push(
      `EXISTS (SELECT 1 FROM fs_favorites f WHERE ${favoriteActorMatchSql('f', '$1', '$2')} AND f.node_id = n.id)`
    );
  }
  if (searchPattern) {
    sqlParams.push(searchPattern);
    conditions.push(`(n.name ILIKE $${sqlParams.length} OR n.virtual_path ILIKE $${sqlParams.length})`);
  }

  const recentJoin = q.view === 'recent' ? 'JOIN fs_user_recent_resources r ON r.node_id = n.id' : '';
  const viewKey = q.view as 'recent' | 'favorites' | 'trash';
  const smartOrder = q.sort
    ? orderSql
    : {
        recent: 'r.accessed_at DESC, n.updated_at DESC',
        trash: 'n.trashed_at DESC NULLS LAST',
        favorites: orderSql,
      }[viewKey];

  const filtered = `FROM fs_nodes n
     JOIN fs_locations l ON l.id = n.location_id AND l.enabled = true
     ${recentJoin}
     WHERE ${conditions.join(' AND ')}`;
  const countRes = await pool.query<{ total: string }>(`SELECT COUNT(*)::text AS total ${filtered}`, sqlParams);
  const position = await resolveListingPage(pool, q, filtered, smartOrder, sqlParams);
  const listParams = [...sqlParams, q.pageSize, (position.page - 1) * q.pageSize];
  const rows = await pool.query<RawNodeRow>(
    `SELECT n.*, ${nodeAuthorityColumns('$1', '$2')},
            EXISTS (SELECT 1 FROM fs_favorites f WHERE ${favoriteActorMatchSql('f', '$1', '$2')} AND f.node_id = n.id) AS is_favorite
     ${filtered}
     ORDER BY ${smartOrder}, n.id
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  const label = viewKey === 'recent' ? '最近使用' : viewKey === 'favorites' ? '收藏' : '回收站';
  return reply.code(200).send({
    items: rows.rows.map((r) => mapFileNode(r, config.appId, session.user)),
    breadcrumbs: [{ id: null, name: label }],
    total: Number(countRes.rows[0]?.total ?? 0),
    canCreate: false,
    ...position,
    pageSize: q.pageSize,
    nextCursor: null,
  });
}
