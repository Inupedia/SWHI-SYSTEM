import type { Pool } from 'pg';
import type { z } from 'zod';
import {
  FileNodeSchema,
  type FileAccessTier,
  type FileEditLockSummary,
  type FileGrantSourceType,
  type FileNode,
  type FileSensitivityLevel,
  type FileShareDirection,
  type FileTag,
} from '@swhi/system-contracts';
import type { MatchedGrantSummary } from '../../auth/authorize-query.js';
import { formatWatermarkText, tierRequiresWatermark } from '../../auth/constraints.js';
import { activeGrantSubjectMatchSql, nodeAclMatchSql } from '../../auth/principals.js';
import type { AncestorAclNode, LocationPermission, NodeAclRule } from '../../auth/acl-evaluator.js';
import {
  isLocationPermittedForActor,
  membershipActorMatchSql,
  nodeActions,
  ownsPersonalNode,
  resolveEffectiveActions,
  resolveEffectiveNodeMembership,
  type FileActor,
} from '../../auth/scope.js';
import type { FileEventBus, NodeChangedEvent } from '../../events/node-events.js';
import { PostgresOutboxEventBus, type OutboxRecordRow } from '../../events/outbox.js';
import type { NodesQuerySchema } from '../../schemas.js';
import { inlineImageFormats } from '../../storage/mime.js';

export interface RawEditLockJson {
  holderUserId: string;
  holderLogin: string;
  holderDisplayName: string;
  clientApp: string;
  clientHost?: string | null;
  baseVersionId?: string | null;
  reason?: string;
  acquiredAt: string;
  renewedAt: string;
  expiresAt: string;
}

export interface RawNodeRow {
  id: string;
  location_id: string;
  parent_id: string | null;
  kind: 'file' | 'folder';
  name: string;
  virtual_path: string;
  mime_type: string;
  extension: string;
  size_bytes: string;
  sha256: string | null;
  etag: string | null;
  version: number;
  current_version_id?: string | null;
  edit_lock?: RawEditLockJson | null;
  owner_login: string;
  owner_user_id?: string | null;
  owner_display_name?: string | null;
  status: 'active' | 'trashed' | 'missing' | 'detached';
  created_at: Date;
  updated_at: Date;
  updated_at_us?: string;
  trashed_at: Date | null;
  location_read_only: boolean;
  location_adapter_kind: string;
  location_category: string;
  membership: LocationPermission | null;
  is_datahub_member?: boolean;
  purge_started_at: Date | null;
  is_favorite: boolean;
  tags: FileTag[];
  acl_chain?: AncestorAclNode[] | null;
  acl_rules?: NodeAclRule[] | null;
  matched_grants?: MatchedGrantSummary[] | null;
  sensitivity_level?: FileSensitivityLevel;
  no_external_share?: boolean;
  max_access_tier?: FileAccessTier;
  storage_bucket?: string | null;
  quota_bytes?: string | number | null;
  shared_by_login?: string | null;
  shared_by_display_name?: string | null;
  share_direction?: FileShareDirection | null;
  share_source_count?: number | string | null;
  share_target_label?: string | null;
  share_permission?: 'read' | 'write' | null;
  grant_source_type?: FileGrantSourceType | null;
  grant_source_id?: string | null;
  pinned_version_id?: string | null;
  grant_access_tier?: FileAccessTier | null;
  grant_watermark?: boolean | null;
}

const OPAQUE_ENTERPRISE_LOGIN_RE = /^enterprise\.[0-9a-f]{16,}$/i;

export function isOpaqueEnterpriseLogin(value: string | null | undefined): boolean {
  return typeof value === 'string' && OPAQUE_ENTERPRISE_LOGIN_RE.test(value.trim());
}

/**
 * Formats a human-readable user display label, hiding opaque enterprise hash logins
 * (`enterprise.<hex>`) whenever a real display name is available (or falling back cleanly).
 */
export function formatDisplayName(
  displayName?: string | null,
  login?: string | null,
  fallback = '企业成员'
): string {
  const cleanDisplay = displayName?.trim();
  if (cleanDisplay && !isOpaqueEnterpriseLogin(cleanDisplay)) {
    return cleanDisplay;
  }
  const cleanLogin = login?.trim();
  if (cleanLogin && !isOpaqueEnterpriseLogin(cleanLogin)) {
    return cleanLogin;
  }
  return fallback;
}

/**
 * Zero-parameter SQL scalar subquery that resolves a human-readable display name
 * from `fs_platform_users` with fallback to the most recent `fs_business_sessions` row.
 */
export function userDisplayNameSubquerySql(userIdExpr: string | null, loginExpr: string): string {
  const platformPredicate = userIdExpr
    ? `((${userIdExpr}) IS NOT NULL AND u.platform_user_id = (${userIdExpr})::text) OR (${loginExpr} IS NOT NULL AND u.user_login = ${loginExpr})`
    : `(${loginExpr} IS NOT NULL AND u.user_login = ${loginExpr})`;
  const platformOrder = userIdExpr
    ? `((${userIdExpr}) IS NOT NULL AND u.platform_user_id = (${userIdExpr})::text) DESC, u.updated_at DESC`
    : `u.updated_at DESC`;
  const sessionPredicate = userIdExpr
    ? `((${userIdExpr}) IS NOT NULL AND s.user_id = (${userIdExpr})::uuid) OR (${loginExpr} IS NOT NULL AND s.user_login = ${loginExpr})`
    : `(${loginExpr} IS NOT NULL AND s.user_login = ${loginExpr})`;
  return `COALESCE(
    (SELECT NULLIF(btrim(u.display_name), '')
     FROM fs_platform_users u
     WHERE ${platformPredicate}
     ORDER BY ${platformOrder}
     LIMIT 1),
    (SELECT NULLIF(btrim(s.user_display_name), '')
     FROM fs_business_sessions s
     WHERE ${sessionPredicate}
     ORDER BY s.created_at DESC
     LIMIT 1),
    ${loginExpr}
  )`;
}

export async function resolveListingPage(
  pool: Pool,
  query: z.infer<typeof NodesQuerySchema>,
  filtered: string,
  order: string,
  params: unknown[]
): Promise<{ page: number; adjacentImageId?: string | null }> {
  if (!query.focusId) return { page: query.page };
  const anchor = `$${params.length + 1}`;
  const orderBy = `${order}, n.id`;
  const ranked = `SELECT n.id, row_number() OVER (ORDER BY ${orderBy}) AS position`;

  if (query.imageStep) {
    const next = query.imageStep === 'next';
    const {
      rows: [image],
    } = await pool.query<{ id: string; position: string }>(
      `WITH ranked AS (
         ${ranked},
         n.kind = 'file' AND n.status IN ('active', 'detached') AND
           (n.extension || ':' || lower(trim(split_part(n.mime_type, ';', 1)))) = ANY($${params.length + 2}::text[])
           AS inline_image
         ${filtered}
       )
       SELECT id, position FROM ranked
       WHERE inline_image AND position ${next ? '>' : '<'} (SELECT position FROM ranked WHERE id = ${anchor})
       ORDER BY position ${next ? 'ASC' : 'DESC'} LIMIT 1`,
      [...params, query.focusId, inlineImageFormats]
    );
    return {
      page: image ? Math.ceil(Number(image.position) / query.pageSize) : query.page,
      adjacentImageId: image?.id ?? null,
    };
  }

  const {
    rows: [focus],
  } = await pool.query<{ position: string }>(
    `SELECT position FROM (${ranked} ${filtered}) ranked WHERE id = ${anchor}`,
    [...params, query.focusId]
  );
  return { page: focus ? Math.ceil(Number(focus.position) / query.pageSize) : query.page };
}

function mapRawEditLock(
  lock: RawEditLockJson | null | undefined,
  actor: FileActor
): FileEditLockSummary | null {
  if (!lock) return null;
  return {
    holderUserId: lock.holderUserId,
    holderLogin: lock.holderLogin,
    holderDisplayName: lock.holderDisplayName || lock.holderLogin,
    clientApp: lock.clientApp,
    clientHost: lock.clientHost ?? null,
    baseVersionId: lock.baseVersionId ?? null,
    reason: lock.reason ?? '',
    acquiredAt: lock.acquiredAt,
    renewedAt: lock.renewedAt,
    expiresAt: lock.expiresAt,
    ownedByMe: lock.holderUserId === actor.id,
  };
}

export function mapFileNode(
  row: RawNodeRow,
  appId: string,
  actor: FileActor,
  options?: { allowTraverseOpen?: boolean }
): FileNode {
  const sizeBytes = Number(row.size_bytes ?? 0);
  const capabilities = nodeActions(row, actor);
  const effectiveMembership = resolveEffectiveNodeMembership(row, actor);
  const hasContainerBrowse = resolveEffectiveActions(row, actor, { containerOnly: true }).has('browse');
  if (
    options?.allowTraverseOpen &&
    capabilities.length === 0 &&
    row.kind === 'folder' &&
    row.status === 'active'
  ) {
    capabilities.push('open');
  }
  if (
    (row.grant_access_tier === 'preview_only' || row.grant_access_tier === 'preview_only_timed') &&
    !capabilities.includes('manageAcl')
  ) {
    const dlIdx = capabilities.indexOf('download');
    if (dlIdx >= 0) capabilities.splice(dlIdx, 1);
    const cpIdx = capabilities.indexOf('copy');
    if (cpIdx >= 0) capabilities.splice(cpIdx, 1);
    const shIdx = capabilities.indexOf('share');
    if (shIdx >= 0) capabilities.splice(shIdx, 1);
  }

  const effectiveTier = row.grant_access_tier ?? row.max_access_tier ?? 'full';
  const watermark =
    Boolean(row.grant_watermark) ||
    (!capabilities.includes('manageAcl') && tierRequiresWatermark(effectiveTier));
  const watermarkText = watermark
    ? formatWatermarkText({
        displayName: actor.displayName,
        login: actor.login,
        employeeNo: actor.employeeNo,
        source: row.grant_source_type ?? 'container',
      })
    : undefined;

  return FileNodeSchema.parse({
    id: row.id,
    resourceRef: {
      resourceId: `swhi:file:${row.id}`,
      kind: row.kind,
      appId,
      locationId: row.location_id,
      name: row.name,
      mimeType: row.mime_type,
      sizeBytes,
      etag: row.etag ?? undefined,
      version: row.version,
      route: `/location/${encodeURIComponent(row.location_id)}?node=${row.id}`,
    },
    locationId: row.location_id,
    parentId: row.parent_id,
    kind: row.kind,
    name: row.name,
    virtualPath: row.virtual_path,
    mimeType: row.mime_type,
    extension: row.extension,
    sizeBytes,
    sha256: row.sha256,
    etag: row.etag,
    version: row.version,
    currentVersionId: row.pinned_version_id ?? row.current_version_id ?? null,
    editLock: mapRawEditLock(row.edit_lock, actor),
    ownerLogin: row.owner_login,
    ownerDisplayName: formatDisplayName(row.owner_display_name, row.owner_login),
    isFavorite: Boolean(row.is_favorite),
    tags: row.tags,
    capabilities,
    canBrowseLocation:
      row.status === 'detached' ||
      row.location_category === 'chat' ||
      !isLocationPermittedForActor(row.location_category, actor)
        ? false
        : row.location_category === 'personal'
          ? ownsPersonalNode(row, actor)
          : capabilities.includes('open') &&
            (hasContainerBrowse ||
              (effectiveMembership !== null && effectiveMembership !== 'none') ||
              row.location_category === 'department' ||
              row.location_category === 'project' ||
              row.location_category === 'knowledge'),
    readOnly: Boolean(row.location_read_only) || row.status === 'detached',
    status: row.status === 'detached' ? 'active' : row.status,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    trashedAt: row.trashed_at ? row.trashed_at.toISOString() : null,
    sharedBy: row.shared_by_login ?? undefined,
    sharedByDisplayName:
      row.shared_by_display_name || row.shared_by_login
        ? formatDisplayName(row.shared_by_display_name, row.shared_by_login)
        : undefined,
    shareDirection: row.share_direction ?? undefined,
    shareSourceCount:
      row.share_source_count != null ? Math.max(1, Number(row.share_source_count)) : undefined,
    shareTargetLabel: row.share_target_label?.trim() || undefined,
    sharePermission: row.share_permission ?? undefined,
    grantSourceType: row.grant_source_type ?? undefined,
    grantSourceId: row.grant_source_id ?? undefined,
    pinnedVersionId: row.pinned_version_id ?? undefined,
    accessTier: effectiveTier,
    watermark,
    watermarkText,
    sensitivityLevel: row.sensitivity_level ?? 'internal',
    noExternalShare: Boolean(row.no_external_share),
    maxAccessTier: row.max_access_tier ?? 'full',
    ...(row.storage_bucket ? { storageBucket: row.storage_bucket } : {}),
    ...(row.quota_bytes != null && Number(row.quota_bytes) > 0
      ? { quotaBytes: Number(row.quota_bytes) }
      : {}),
  });
}

export function nodeAuthorityColumns(userIdParameter: string, loginParameter: string): string {
  return `l.read_only AS location_read_only, l.category AS location_category, l.adapter_kind AS location_adapter_kind,
    ${userDisplayNameSubquerySql('n.owner_user_id', 'n.owner_login')} AS owner_display_name,
    (SELECT m.permission FROM fs_space_memberships m
     WHERE m.location_id = l.id AND ${membershipActorMatchSql('m', userIdParameter, loginParameter)} AND m.active
     ORDER BY (m.user_id IS NOT NULL) DESC,
              CASE m.permission WHEN 'admin' THEN 3 WHEN 'write' THEN 2 ELSE 1 END DESC
     LIMIT 1) AS membership,
    EXISTS (
      SELECT 1 FROM fs_principal_members pm
      WHERE pm.user_id = ${userIdParameter}::uuid
        AND pm.principal_type = 'org_role'
        AND pm.principal_id = 'datahub_member'
        AND pm.valid_to IS NULL
    ) AS is_datahub_member,
    (SELECT sb.config_ref->>'bucket' FROM fs_storage_backends sb WHERE sb.id = n.storage_backend_id LIMIT 1) AS storage_bucket,
    COALESCE(
      (WITH RECURSIVE anc AS (
         SELECT n.id AS id, n.parent_id AS parent_id, n.acl_inherit AS acl_inherit, 0 AS depth
         UNION ALL
         SELECT p.id, p.parent_id, p.acl_inherit, anc.depth + 1
         FROM fs_nodes p JOIN anc ON p.id = anc.parent_id
       )
       SELECT jsonb_agg(jsonb_build_object('id', anc.id, 'depth', anc.depth, 'aclInherit', anc.acl_inherit) ORDER BY anc.depth DESC)
       FROM anc),
      '[]'::jsonb
    ) AS acl_chain,
    COALESCE(
      (WITH RECURSIVE anc AS (
         SELECT n.id AS id, n.parent_id AS parent_id
         UNION ALL
         SELECT p.id, p.parent_id
         FROM fs_nodes p JOIN anc ON p.id = anc.parent_id
       )
       SELECT jsonb_agg(jsonb_build_object(
         'nodeId', a.node_id,
         'principalType', a.principal_type,
         'principalId', a.principal_id,
         'effect', a.effect,
         'actions', a.actions,
         'inherit', a.inherit
       ))
       FROM fs_node_acls a
       JOIN anc ON anc.id = a.node_id
       WHERE ${nodeAclMatchSql({ alias: 'a', userIdParam: userIdParameter, loginParam: loginParameter })}),
      '[]'::jsonb
    ) AS acl_rules,
    (SELECT v.id FROM fs_file_versions v
     WHERE v.node_id = n.id
     ORDER BY (v.version = n.version) DESC, v.version DESC
     LIMIT 1) AS current_version_id,
    (SELECT jsonb_agg(jsonb_build_object(
       'id', g.id,
       'versionId', g.version_id,
       'subjectType', g.subject_type,
       'subjectId', g.subject_id,
       'actions', g.actions,
       'accessTier', g.access_tier,
       'watermark', g.watermark,
       'sourceType', g.source_type,
       'sourceId', g.source_id,
       'sourceSeq', g.source_seq,
       'projectId', g.project_id,
       'grantedByLogin', g.granted_by_login
     ) ORDER BY g.granted_at DESC)
     FROM fs_grants g
     WHERE g.resource_id = n.id
       AND ${activeGrantSubjectMatchSql({
         alias: 'g',
         userIdParam: userIdParameter,
         loginParam: loginParameter,
       })}) AS matched_grants,
    (SELECT jsonb_build_object(
       'holderUserId', el.holder_user_id,
       'holderLogin', el.holder_login,
       'holderDisplayName', el.holder_display_name,
       'clientApp', el.client_app,
       'clientHost', el.client_host,
       'baseVersionId', el.base_version_id,
       'reason', el.reason,
       'acquiredAt', to_char(el.acquired_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       'renewedAt', to_char(el.renewed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       'expiresAt', to_char(el.expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
     )
     FROM fs_edit_locks el
     WHERE el.node_id = n.id AND el.expires_at > now()
     LIMIT 1) AS edit_lock,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('name', t.name, 'color', t.color) ORDER BY t.normalized_name)
      FROM fs_node_tags t WHERE t.node_id = n.id), '[]'::jsonb) AS tags`;
}

export function encodeContentDisposition(disposition: 'inline' | 'attachment', filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(filename);
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export function publishFileEvents(
  eventBus: FileEventBus | undefined,
  outboxRows: readonly (OutboxRecordRow | null | undefined)[],
  fallbackEvents: readonly NodeChangedEvent[]
): void {
  if (!eventBus) return;
  const nonNullRows = outboxRows.filter((row): row is OutboxRecordRow => Boolean(row));
  if (eventBus instanceof PostgresOutboxEventBus && nonNullRows.length > 0) {
    eventBus.dispatchCommittedRows(nonNullRows);
    return;
  }
  for (const ev of fallbackEvents) {
    eventBus.publish(ev);
  }
}
