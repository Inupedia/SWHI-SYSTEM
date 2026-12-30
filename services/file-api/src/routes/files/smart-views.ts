import type { FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import type { z } from 'zod';
import { activeGrantSubjectMatchSql } from '../../auth/principals.js';
import {
  datahubMenuPermissionLevel,
  favoriteActorMatchSql,
  isLocationPermittedForActor,
  membershipActorMatchSql,
  personalOwnerMatchSql,
} from '../../auth/scope.js';
import {
  hasNoInheritedDenySql,
  inheritedSubtreeAclActionSql,
} from '../../auth/subfolder-traversal.js';
import { sendError, type AuthenticatedFileSession } from '../../auth/session.js';
import type { FileApiConfig } from '../../config/env.js';
import type { NodesQuerySchema } from '../../schemas.js';
import {
  mapFileNode,
  nodeAuthorityColumns,
  resolveListingPage,
  userDisplayNameSubquerySql,
  type RawNodeRow,
} from './shared.js';
import { clearanceSqlPredicate, handleSharedSmartView } from './shared-view.js';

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

  const actorRoles = Array.isArray(session.user.roles) ? session.user.roles : [];
  const isPlatformAdmin = actorRoles.includes('platform_admin');
  const datahubMenuPerm = datahubMenuPermissionLevel(session.user);
  const permittedCategories = (
    ['personal', 'department', 'project', 'datahub', 'knowledge', 'location'] as const
  ).filter((cat) => isLocationPermittedForActor(cat, session.user));
  const unbrokenInheritanceSql = `NOT EXISTS (
    WITH RECURSIVE anc AS (
      SELECT n.id, n.parent_id, n.acl_inherit
      UNION ALL
      SELECT p.id, p.parent_id, p.acl_inherit
      FROM fs_nodes p JOIN anc ON p.id = anc.parent_id
    )
    SELECT 1 FROM anc WHERE acl_inherit = false
  )`;

  if (q.view === 'search') {
    const sqlParams: unknown[] = [
      session.user.id,
      login,
      actorRoles,
      isPlatformAdmin,
      permittedCategories,
      datahubMenuPerm,
    ];
    const subtreeBrowseAclSql = inheritedSubtreeAclActionSql({
      nodeAlias: 'n',
      requiredAction: 'browse',
      userIdParam: '$1',
      loginParam: '$2',
      rolesParam: '$3',
    });
    const noInheritedBrowseDenySql = hasNoInheritedDenySql({
      nodeAlias: 'n',
      action: 'browse',
      userIdParam: '$1',
      loginParam: '$2',
      rolesParam: '$3',
    });
    const conditions = [
      "n.status = 'active'",
      'NOT fs_hidden_by_parent(n.parent_id)',
      clearanceSqlPredicate('n', '$1'),
      `((l.category = 'personal' AND l.category = ANY($5::text[]) AND ${personalOwnerMatchSql('n', '$1', '$2')})
         OR (l.category NOT IN ('personal', 'chat') AND l.category = ANY($5::text[]) AND (
           $4::boolean
           OR EXISTS (
             SELECT 1 FROM fs_space_memberships m
             WHERE m.location_id = l.id AND ${membershipActorMatchSql('m', '$1', '$2')} AND m.active AND m.permission = 'admin'
           )
           OR (l.category = 'datahub' AND $6::text = 'admin')
           OR (
             ${unbrokenInheritanceSql}
             AND ${noInheritedBrowseDenySql}
             AND (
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
               OR (l.category = 'datahub' AND (
                 $6::text IN ('read', 'write', 'admin')
                 OR ($6::text IN ('read_only_cap') AND EXISTS (
                   SELECT 1 FROM fs_principal_members pm
                   WHERE pm.user_id = $1::uuid AND pm.principal_type = 'org_role' AND pm.principal_id = 'datahub_member' AND pm.valid_to IS NULL
                 ))
                 OR ($6::text IS NULL AND EXISTS (
                   SELECT 1 FROM fs_principal_members pm
                   WHERE pm.user_id = $1::uuid AND pm.principal_type = 'org_role' AND pm.principal_id = 'datahub_member' AND pm.valid_to IS NULL
                 ))
               ))
             )
           )
           OR (${subtreeBrowseAclSql})
         ))
         OR EXISTS (
           SELECT 1 FROM fs_grants g
           WHERE g.resource_id = n.id
             AND ${activeGrantSubjectMatchSql({ alias: 'g', userIdParam: '$1', loginParam: '$2', rolesParam: '$3' })}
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
    if (q.owner?.trim()) {
      const ownerTrimmed = q.owner.trim();
      sqlParams.push(ownerTrimmed.toLowerCase());
      const exactIdx = `$${sqlParams.length}`;
      sqlParams.push(`%${ownerTrimmed.replace(/[\\%_]/g, '\\$&')}%`);
      const likeIdx = `$${sqlParams.length}`;
      conditions.push(
        `(lower(n.owner_login) = ${exactIdx} OR ${userDisplayNameSubquerySql('n.owner_user_id', 'n.owner_login')} ILIKE ${likeIdx})`
      );
    }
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

  // Smart view: Unified "共享" (both sent & received shares, chat attachments, and collab grants — deduplicated)
  if (q.view === 'shared') {
    return handleSharedSmartView({
      pool,
      config,
      session,
      query: q,
      searchPattern,
      orderSql,
      reply,
    });
  }

  // Smart views: recent / favorites / trash
  const sqlParams: unknown[] = [
    session.user.id,
    login,
    actorRoles,
    isPlatformAdmin,
    permittedCategories,
    datahubMenuPerm,
  ];
  const allowedMemberships = q.view === 'trash' ? "AND m.permission IN ('write', 'admin')" : '';
  const requiredSmartAction: 'browse' | 'delete' = q.view === 'trash' ? 'delete' : 'browse';
  const subtreeSmartAclSql = inheritedSubtreeAclActionSql({
    nodeAlias: 'n',
    requiredAction: requiredSmartAction,
    userIdParam: '$1',
    loginParam: '$2',
    rolesParam: '$3',
  });
  const noInheritedSmartDenySql = hasNoInheritedDenySql({
    nodeAlias: 'n',
    action: requiredSmartAction,
    userIdParam: '$1',
    loginParam: '$2',
    rolesParam: '$3',
  });
  const accessSql = `(
    (l.category = 'personal' AND l.category = ANY($5::text[]) AND ${personalOwnerMatchSql('n', '$1', '$2')})
    OR (l.category NOT IN ('personal', 'chat') AND l.category = ANY($5::text[]) AND (
      ($4::boolean AND NOT l.read_only)
      OR EXISTS (
        SELECT 1 FROM fs_space_memberships m
        WHERE m.location_id = l.id AND ${membershipActorMatchSql('m', '$1', '$2')} AND m.active = true AND m.permission = 'admin'
      )
      OR (l.category = 'datahub' AND $6::text = 'admin' ${q.view === 'trash' ? 'AND NOT l.read_only' : ''})
      OR (
        ${unbrokenInheritanceSql}
        AND ${noInheritedSmartDenySql}
        AND (
          EXISTS (SELECT 1 FROM fs_space_memberships m WHERE m.location_id = l.id AND ${membershipActorMatchSql('m', '$1', '$2')} AND m.active = true ${allowedMemberships})
          OR (l.category = 'datahub' ${q.view === 'trash' ? 'AND NOT l.read_only' : ''} AND (
            ${q.view === 'trash' ? "$6::text IN ('write', 'admin')" : "$6::text IN ('read', 'write', 'admin')"}
            ${
              q.view !== 'trash'
                ? `OR ($6::text = 'read_only_cap' AND EXISTS (
                     SELECT 1 FROM fs_principal_members pm
                     WHERE pm.user_id = $1::uuid AND pm.principal_type = 'org_role' AND pm.principal_id = 'datahub_member' AND pm.valid_to IS NULL
                   ))`
                : ''
            }
            OR ($6::text IS NULL AND EXISTS (
              SELECT 1 FROM fs_principal_members pm
              WHERE pm.user_id = $1::uuid AND pm.principal_type = 'org_role' AND pm.principal_id = 'datahub_member' AND pm.valid_to IS NULL
            ))
          ))
          ${q.view !== 'trash' ? "OR l.category = 'knowledge'" : ''}
        )
      )
      OR (${subtreeSmartAclSql})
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
