import {
  checkNodeAccess,
  ownsPersonalNode,
  type FileActor,
  type FileQueries,
  type ScopedFileNode,
} from './scope.js';
import type { VersionRetentionState } from '../storage/retention.js';

export interface VersionAccessRow {
  id: string;
  version: number;
  storage_key: string;
  size_bytes: string;
  sha256: string | null;
  etag: string | null;
  mime_type: string;
  retention_state: VersionRetentionState;
  created_at: Date;
}

export type VersionReadAccessResult =
  | {
      allowed: true;
      node: ScopedFileNode;
      version: VersionAccessRow;
      accessibleViaRetention: boolean;
      canBrowse: boolean;
      canShare: boolean;
      canDownload: boolean;
      canPreview: boolean;
    }
  | {
      allowed: false;
      reason: 'NOT_FOUND' | 'FORBIDDEN' | 'VERSION_GONE' | 'NOT_A_FILE';
    };

/**
 * Pure policy decision for whether a specific version of a trashed or ancestor-trashed node
 * remains readable via its formal submission retention lifecycle.
 *
 * Security invariant (P0-1):
 * - NEVER allows ordinary (`standard`) or unconfirmed (`pending_submission`) versions to bypass Trash.
 * - NEVER grants access without live authorization (space/ACL read, direct share, or explicit submission link authorization).
 */
export function evaluateTrashedVersionPolicy(params: {
  nodeStatus: 'active' | 'trashed' | 'missing';
  hiddenByParent: boolean;
  purgeStarted: boolean;
  retentionState: VersionRetentionState;
  hasLiveNodeReadAccess: boolean;
  hasAuthorizedSubmissionLink: boolean;
}): { allowed: boolean; reason?: 'NOT_FOUND' | 'FORBIDDEN'; accessibleViaRetention: boolean } {
  const isInTrash = params.nodeStatus === 'trashed' || params.hiddenByParent;
  if (!isInTrash) {
    if (params.nodeStatus !== 'active') {
      return { allowed: false, reason: 'NOT_FOUND', accessibleViaRetention: false };
    }
    if (!params.hasLiveNodeReadAccess && !params.hasAuthorizedSubmissionLink) {
      return { allowed: false, reason: 'FORBIDDEN', accessibleViaRetention: false };
    }
    return { allowed: true, accessibleViaRetention: false };
  }

  if (params.purgeStarted) {
    return { allowed: false, reason: 'NOT_FOUND', accessibleViaRetention: false };
  }

  const isFormallyRetained =
    params.retentionState === 'pinned_submission' || params.retentionState === 'archived';
  if (!isFormallyRetained) {
    return { allowed: false, reason: 'NOT_FOUND', accessibleViaRetention: false };
  }

  // Strictly enforce live authorization even for formally retained submission versions
  if (!params.hasLiveNodeReadAccess && !params.hasAuthorizedSubmissionLink) {
    return { allowed: false, reason: 'FORBIDDEN', accessibleViaRetention: false };
  }

  return { allowed: true, accessibleViaRetention: true };
}

/**
 * Resolves live authorization + immutable version metadata for a pinned `versionId`.
 *
 * Handles the P0-1 formal submission lifecycle:
 * - Active managed files: standard live `checkNodeAccess` (or explicit formal submission link grant).
 * - Trashed files or files under a trashed parent folder:
 *   ONLY versions with `retention_state IN ('pinned_submission', 'archived')` remain readable,
 *   AND ONLY when the requesting user passes live authorization (space/ACL read, personal ownership,
 *   active direct share, or explicit submission link grant). Unauthorized users always receive `FORBIDDEN`.
 */
export async function checkVersionReadAccess(
  db: FileQueries,
  actor: FileActor,
  nodeId: string,
  versionId: string
): Promise<VersionReadAccessResult> {
  const actorRoles = Array.isArray(actor.roles) ? actor.roles : [];

  // Load node & live authorization without letting trashed state mask the user's membership/ACL
  const access = await checkNodeAccess(db, actor, nodeId, 'read', {
    allowTrash: true,
    allowHiddenByParent: true,
  });

  if (access.reason === 'NOT_FOUND') {
    return { allowed: false, reason: 'NOT_FOUND' };
  }

  // Even if checkNodeAccess returned FORBIDDEN, check if the node exists and actor has an explicit submission link grant
  let node = access.node;
  if (!node) {
    const fallback = await db.query<ScopedFileNode>(
      `SELECT n.*, l.category AS location_category, l.read_only AS location_read_only,
              l.adapter_kind AS location_adapter_kind,
              CASE WHEN n.parent_id IS NULL THEN false ELSE fs_hidden_by_parent(n.parent_id) END AS hidden_by_parent
       FROM fs_nodes n
       JOIN fs_locations l ON l.id = n.location_id AND l.enabled
       WHERE n.id = $1`,
      [nodeId]
    );
    node = fallback.rows[0];
    if (!node) {
      return { allowed: false, reason: 'NOT_FOUND' };
    }
  }

  if (node.kind !== 'file' || node.location_adapter_kind !== 'managed_posix') {
    return { allowed: false, reason: 'NOT_A_FILE' };
  }

  const {
    rows: [version],
  } = await db.query<VersionAccessRow>(
    `SELECT id, version, storage_key, size_bytes, sha256, etag, mime_type, retention_state, created_at
     FROM fs_file_versions
     WHERE node_id = $1 AND id = $2`,
    [node.id, versionId]
  );

  // Check if actor has an explicit business submission authorization on this version
  let hasAuthorizedSubmissionLink = false;
  if (version && (version.retention_state === 'pinned_submission' || version.retention_state === 'archived')) {
    const linkGrant = await db.query<{ authorized: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM fs_resource_links rl
         WHERE rl.node_id = $1
           AND rl.version_id = $2
           AND rl.purpose = 'submission'
           AND (
             $3::uuid = ANY(rl.authorized_user_ids)
             OR (cardinality(rl.authorized_roles) > 0 AND rl.authorized_roles && $4::text[])
           )
       ) AS authorized`,
      [node.id, version.id, actor.id, actorRoles]
    );
    hasAuthorizedSubmissionLink = Boolean(linkGrant.rows[0]?.authorized);
  }

  // If actor lacks ANY authorization for this node/version, fail closed with FORBIDDEN before revealing version existence
  if (!access.allowed && !hasAuthorizedSubmissionLink) {
    return { allowed: false, reason: 'FORBIDDEN' };
  }

  if (!version) {
    const isInTrash = node.status === 'trashed' || node.hidden_by_parent;
    return { allowed: false, reason: isInTrash ? 'NOT_FOUND' : 'VERSION_GONE' };
  }

  const decision = evaluateTrashedVersionPolicy({
    nodeStatus: node.status,
    hiddenByParent: Boolean(node.hidden_by_parent),
    purgeStarted: Boolean(node.purge_started_at),
    retentionState: version.retention_state,
    hasLiveNodeReadAccess: access.allowed,
    hasAuthorizedSubmissionLink,
  });

  if (!decision.allowed) {
    return { allowed: false, reason: decision.reason ?? 'NOT_FOUND' };
  }

  const effective = access.effectiveActions;
  const canBrowse =
    !decision.accessibleViaRetention &&
    (node.location_category === 'personal'
      ? ownsPersonalNode(node, actor)
      : node.membership !== null &&
        node.membership !== undefined &&
        node.membership !== 'none' &&
        (effective ? effective.has('browse') : true));
  const canShare =
    !decision.accessibleViaRetention &&
    !node.location_read_only &&
    (effective ? effective.has('share') : ownsPersonalNode(node, actor) || node.membership === 'admin');
  const canDownload = hasAuthorizedSubmissionLink || (effective ? effective.has('download') : true);
  const canPreview = hasAuthorizedSubmissionLink || (effective ? effective.has('preview') : true);

  return {
    allowed: true,
    node,
    version,
    accessibleViaRetention: decision.accessibleViaRetention,
    canBrowse,
    canShare,
    canDownload,
    canPreview,
  };
}
