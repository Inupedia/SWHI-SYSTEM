import type { FileAccessDeniedBy, FileAccessTier, FileAccessVia } from '@swhi/system-contracts';
import { authorize, type AuthorizedVersionRow } from './authorize.js';
import {
  ownsPersonalOrChatNode,
  type FileActor,
  type FileQueries,
  type ScopedFileNode,
} from './scope.js';
import type { VersionRetentionState } from '../storage/retention.js';

export type VersionAccessRow = AuthorizedVersionRow;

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
      effectiveTier: FileAccessTier;
      watermark: boolean;
      watermarkText: string | null;
      via: FileAccessVia[];
    }
  | {
      allowed: false;
      reason: 'NOT_FOUND' | 'FORBIDDEN' | 'VERSION_GONE' | 'NOT_A_FILE';
      deniedBy?: FileAccessDeniedBy | null;
    };

/**
 * Pure policy decision for whether a specific version of a trashed or ancestor-trashed node
 * remains readable via its formal submission retention lifecycle.
 */
export function evaluateTrashedVersionPolicy(params: {
  nodeStatus: 'active' | 'trashed' | 'missing' | 'detached';
  hiddenByParent: boolean;
  purgeStarted: boolean;
  retentionState: VersionRetentionState;
  hasLiveNodeReadAccess: boolean;
  hasAuthorizedSubmissionLink: boolean;
}): { allowed: boolean; reason?: 'NOT_FOUND' | 'FORBIDDEN'; accessibleViaRetention: boolean } {
  const isInTrash = params.nodeStatus === 'trashed' || params.hiddenByParent;
  if (!isInTrash) {
    if (params.nodeStatus !== 'active' && params.nodeStatus !== 'detached') {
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

  if (!params.hasLiveNodeReadAccess && !params.hasAuthorizedSubmissionLink) {
    return { allowed: false, reason: 'FORBIDDEN', accessibleViaRetention: false };
  }

  return { allowed: true, accessibleViaRetention: true };
}

/**
 * Resolves live authorization + immutable version metadata for a pinned `versionId`
 * by delegating to the single unified `authorize()` engine.
 */
export async function checkVersionReadAccess(
  db: FileQueries,
  actor: FileActor,
  nodeId: string,
  versionId: string
): Promise<VersionReadAccessResult> {
  const decision = await authorize(db, actor, 'read', { resourceId: nodeId, versionId });
  if (!decision.allowed || !decision.node || !decision.version) {
    const reason =
      decision.reason === 'VERSION_GONE'
        ? 'VERSION_GONE'
        : decision.reason === 'NOT_A_FILE'
          ? 'NOT_A_FILE'
          : decision.reason === 'FORBIDDEN'
            ? 'FORBIDDEN'
            : 'NOT_FOUND';
    return { allowed: false, reason, ...(decision.deniedBy ? { deniedBy: decision.deniedBy } : {}) };
  }

  const { node, version, effectiveActions } = decision;
  const canBrowse =
    !decision.accessibleViaRetention &&
    node.status !== 'detached' &&
    node.location_category !== 'chat' &&
    (node.location_category === 'personal'
      ? ownsPersonalOrChatNode(node, actor)
      : effectiveActions.has('browse'));
  const canShare =
    !decision.accessibleViaRetention &&
    !node.location_read_only &&
    effectiveActions.has('share');

  return {
    allowed: true,
    node,
    version,
    accessibleViaRetention: decision.accessibleViaRetention,
    canBrowse,
    canShare,
    canDownload: effectiveActions.has('download'),
    canPreview: effectiveActions.has('preview'),
    effectiveTier: decision.effectiveTier,
    watermark: decision.watermark,
    watermarkText: decision.watermarkText,
    via: decision.via,
  };
}
