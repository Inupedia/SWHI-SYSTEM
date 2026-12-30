import type {
  FileAccessDeniedBy,
  FileAccessExplanation,
  FileAccessTier,
  FileAccessVia,
  FileAclAction,
  FileGrantSourceType,
  FileResourceSecurityPolicy,
  FileSensitivityLevel,
} from '@swhi/system-contracts';
import {
  loadAuthorizeNodeRow,
  type MatchedGrantSummary,
} from './authorize-query.js';
import {
  evaluateMandatoryConstraints,
  formatWatermarkText,
  isExternalGrantTarget,
  leastRestrictiveAccessTier,
} from './constraints.js';
import {
  ALL_FILE_ACL_ACTIONS,
  baselineActionsForPermission,
  computeEffectiveAclActions,
  MUTATING_ACL_ACTIONS,
} from './acl-evaluator.js';
import {
  isLocationPermittedForActor,
  ownsPersonalOrChatNode,
  satisfiesRequiredAccess,
  type FileActor,
  type FileQueries,
  type RequiredNodeAccess,
  type ScopedFileNode,
} from './scope.js';
import type { VersionRetentionState } from '../storage/retention.js';
import { formatDisplayName } from '../routes/files/shared.js';

export type { MatchedGrantSummary };

export interface AuthorizedVersionRow {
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

export interface AuthorizeTarget {
  resourceId: string;
  versionId?: string | null;
}

export interface AuthorizeOptions {
  allowTrash?: boolean;
  allowHiddenByParent?: boolean;
  allowPinnedMetadataOnLatest?: boolean;
  contextSourceType?: FileGrantSourceType;
}

export interface AuthorizationDecision {
  allowed: boolean;
  reason?: 'NOT_FOUND' | 'FORBIDDEN' | 'READ_ONLY_MOUNT' | 'VERSION_GONE' | 'NOT_A_FILE';
  node?: ScopedFileNode;
  version?: AuthorizedVersionRow;
  accessibleViaRetention: boolean;
  effectiveActions: Set<FileAclAction>;
  effectiveTier: FileAccessTier;
  watermark: boolean;
  watermarkText: string | null;
  policy: FileResourceSecurityPolicy;
  actorClearance: FileSensitivityLevel;
  via: FileAccessVia[];
  deniedBy: FileAccessDeniedBy | null;
}

const DEFAULT_POLICY: FileResourceSecurityPolicy = {
  sensitivityLevel: 'internal',
  noExternalShare: false,
  maxAccessTier: 'full',
};

/** Single unified authorization entrypoint for `file-api` (ADR-031). */
export async function authorize(
  db: FileQueries,
  actor: FileActor,
  required: RequiredNodeAccess,
  target: AuthorizeTarget,
  options: AuthorizeOptions = {}
): Promise<AuthorizationDecision> {
  const actorRoles = Array.isArray(actor.roles) ? actor.roles : [];
  const node = await loadAuthorizeNodeRow(db, target.resourceId, actor, actorRoles);
  const actorClearance: FileSensitivityLevel =
    actor.clearanceLevel ?? node?.db_actor_clearance ?? 'controlled';

  if (!node) {
    return emptyDeniedDecision('NOT_FOUND', actorClearance);
  }

  const policy: FileResourceSecurityPolicy = {
    sensitivityLevel: node.sensitivity_level ?? 'internal',
    noExternalShare: Boolean(node.no_external_share),
    maxAccessTier: node.max_access_tier ?? 'full',
  };

  let version: AuthorizedVersionRow | undefined;
  if (target.versionId) {
    if (node.kind !== 'file' || node.location_adapter_kind !== 'managed_posix') {
      return emptyDeniedDecision('NOT_A_FILE', actorClearance, policy);
    }
    const verRes = await db.query<AuthorizedVersionRow>(
      `SELECT id, version, storage_key, size_bytes, sha256, etag, mime_type, retention_state, created_at
       FROM fs_file_versions
       WHERE node_id = $1 AND id = $2`,
      [node.id, target.versionId]
    );
    version = verRes.rows[0];
  }

  const isDetached = node.status === 'detached';
  const canUseContainer = !isDetached && isLocationPermittedForActor(node.location_category, actor);
  const isOwnerScoped = node.location_category === 'personal' || node.location_category === 'chat';
  const ownsResource = canUseContainer && ownsPersonalOrChatNode(node, actor);
  const membership = !canUseContainer || isOwnerScoped ? null : node.membership;
  const baseline = canUseContainer ? baselineActionsForPermission(membership, ownsResource) : [];

  const ancestors = !canUseContainer || !Array.isArray(node.acl_chain) ? [] : node.acl_chain;
  const rules = isDetached || !Array.isArray(node.acl_rules) ? [] : node.acl_rules;
  const containerAndOwnerActions = !canUseContainer
    ? new Set<FileAclAction>()
    : computeEffectiveAclActions({
        spaceBaseline: baseline,
        ancestors,
        rules,
        isPersonalOwner: ownsResource,
        isSpaceAdmin: membership === 'admin',
        locationReadOnly: Boolean(node.location_read_only),
        directlyShared: false,
      });

  if (canUseContainer && node.location_category === 'department' && node.dept_lead_subtree_read) {
    const explicitDenies = new Set<FileAclAction>();
    for (const r of rules) {
      if (r.effect === 'deny') {
        for (const act of r.actions) explicitDenies.add(act);
      }
    }
    for (const readAct of ['browse', 'preview', 'download'] as const) {
      if (!explicitDenies.has(readAct)) {
        containerAndOwnerActions.add(readAct);
      }
    }
  }

  const via: FileAccessVia[] = [];
  if (ownsResource && containerAndOwnerActions.size > 0) {
    via.push({
      path: 'ownership',
      summary: node.location_category === 'chat' ? '通讯上传文件所有者' : '个人空间文件所有者',
      actions: [...containerAndOwnerActions],
    });
  } else if (containerAndOwnerActions.size > 0) {
    via.push({
      path: 'container',
      summary: node.dept_lead_subtree_read
        ? '部门空间成员或上级部门负责人向下只读继承'
        : `空间与目录 ACL 继承（${node.location_id}）`,
      actions: [...containerAndOwnerActions],
    });
  }

  const rawGrants: MatchedGrantSummary[] = Array.isArray(node.matched_grants)
    ? [...node.matched_grants]
    : [];
  if (!isDetached && rawGrants.length === 0 && node.directly_shared) {
    rawGrants.push({
      id: '00000000-0000-4000-8000-000000000000',
      versionId: null,
      subjectType: 'user',
      subjectId: actor.id,
      actions: ['browse', 'preview', 'download'],
      accessTier: 'full',
      watermark: false,
      sourceType: 'share',
      sourceId: node.id,
      sourceSeq: null,
      projectId: null,
      grantedByLogin: node.owner_login,
    });
  }

  const applicableGrants = rawGrants.filter((g) => {
    if (target.versionId) return g.versionId === null || g.versionId === target.versionId;
    if (g.versionId === null) return true;
    if (node.current_version_id && g.versionId === node.current_version_id) return true;
    return Boolean(options.allowPinnedMetadataOnLatest);
  });

  const directTargetDenies = new Set<FileAclAction>();
  for (const r of rules) {
    if (r.nodeId === node.id && r.effect === 'deny') {
      for (const act of r.actions) directTargetDenies.add(act);
    }
  }

  const unionActions = new Set<FileAclAction>(containerAndOwnerActions);
  const hasOwnershipOrContainerAccess = containerAndOwnerActions.size > 0;
  let candidateTier: FileAccessTier = hasOwnershipOrContainerAccess ? 'full' : 'preview_only_timed';
  let candidateWatermark = !hasOwnershipOrContainerAccess;
  let anyInternalGrant = false;

  for (const g of applicableGrants) {
    const grantActions = g.actions.filter((a) => !directTargetDenies.has(a));
    if (grantActions.length === 0) continue;
    for (const act of grantActions) unionActions.add(act);

    const external =
      (g.sourceType === 'share' || g.sourceType === 'message') &&
      isExternalGrantTarget({
        locationCategory: node.location_category,
        resourceProjectId: node.owning_project_id,
        resourceDeptId: node.owning_dept_id,
        subjectType: g.subjectType,
        subjectId: g.subjectId,
        targetConversationProjectId: g.projectId,
      });
    if (!external) anyInternalGrant = true;

    if (!hasOwnershipOrContainerAccess) {
      candidateTier = leastRestrictiveAccessTier(candidateTier, g.accessTier);
      candidateWatermark = candidateWatermark && (g.watermark || g.accessTier !== 'full');
    }

    const sourceLabelMap: Record<FileGrantSourceType, string> = {
      message: '即时通讯',
      share: '直接共享',
      submission: '专业提资',
      review: '校审流程',
      delivery: '正式交付',
    };
    const granterName = formatDisplayName(g.grantedByDisplayName, g.grantedByLogin);
    const targetDesc = g.subjectLabel?.trim()
      ? g.subjectType === 'conversation'
        ? `会话「${g.subjectLabel.trim()}」`
        : formatDisplayName(g.subjectLabel, g.subjectId)
      : g.subjectType === 'conversation'
        ? '即时通讯会话'
        : `${g.subjectType}:${g.subjectId}`;
    via.push({
      path: 'grant',
      summary: `通过${sourceLabelMap[g.sourceType]}授权（由 ${granterName} 共享至 ${targetDesc}${
        g.versionId ? '，固定版本' : ''
      }）`,
      actions: grantActions,
      sourceType: g.sourceType,
      sourceId: g.sourceId,
      principal: `${g.subjectType}:${g.subjectId}`,
    });
  }

  if (applicableGrants.length === 0 && !hasOwnershipOrContainerAccess) {
    candidateTier = 'full';
    candidateWatermark = false;
  }

  const isOwnerOrManager =
    ownsResource || membership === 'admin' || containerAndOwnerActions.has('manage');
  const isArchivist =
    actorRoles.includes('archivist') ||
    actorRoles.includes('platform_admin') ||
    isOwnerOrManager;
  const isFormalDelivery =
    node.virtual_path.includes('/06 正式交付/') || node.virtual_path.endsWith('/06 正式交付');

  const constrained = evaluateMandatoryConstraints({
    candidateActions: unionActions,
    candidateTier,
    candidateWatermark,
    hasOwnershipOrContainerAccess,
    hasOnlyExternalGrantAccess:
      !hasOwnershipOrContainerAccess && applicableGrants.length > 0 && !anyInternalGrant,
    isOwnerOrManager,
    isArchivist,
    locationCategory: node.location_category,
    locationReadOnly: Boolean(node.location_read_only),
    projectArchived: node.owning_project_status === 'archived',
    isFormalDelivery,
    policy,
    actorClearance,
  });

  if (isDetached) {
    constrained.actions.delete('browse');
    for (const mut of MUTATING_ACL_ACTIONS) {
      constrained.actions.delete(mut);
    }
  }

  const isInTrash = node.status === 'trashed' || Boolean(node.hidden_by_parent);
  let accessibleViaRetention = false;

  if (target.versionId) {
    const hasAnyReadAuth =
      constrained.actions.has('browse') ||
      constrained.actions.has('preview') ||
      constrained.actions.has('download');
    if (!hasAnyReadAuth) {
      if (isDetached) {
        return emptyDeniedDecision('NOT_FOUND', actorClearance, policy);
      }
      return {
        allowed: false,
        reason: 'FORBIDDEN',
        node,
        accessibleViaRetention: false,
        effectiveActions: constrained.actions,
        effectiveTier: constrained.effectiveTier,
        watermark: constrained.watermark,
        watermarkText: null,
        policy,
        actorClearance,
        via,
        deniedBy:
          constrained.deniedBy ?? {
            constraint: 'no_grant_or_acl',
            reason: '未命中任何所有权、空间目录 ACL 或有效授权记录',
          },
      };
    }

    if (!version) {
      return emptyDeniedDecision(isInTrash ? 'NOT_FOUND' : 'VERSION_GONE', actorClearance, policy);
    }

    if (isInTrash) {
      const retained =
        !node.purge_started_at &&
        (version.retention_state === 'pinned_submission' ||
          version.retention_state === 'archived');
      if (!retained) {
        return emptyDeniedDecision('NOT_FOUND', actorClearance, policy);
      }
      accessibleViaRetention = true;
      for (const act of [...constrained.actions]) {
        if (act !== 'preview' && act !== 'download') constrained.actions.delete(act);
      }
      via.push({
        path: 'retention',
        summary: `正式提资/归档版本保留期可读（${version.retention_state}）`,
        actions: [...constrained.actions],
      });
    } else if (node.status !== 'active' && !isDetached) {
      return emptyDeniedDecision('NOT_FOUND', actorClearance, policy);
    }
  } else if (
    (!options.allowHiddenByParent && node.hidden_by_parent) ||
    (!options.allowTrash && node.status === 'trashed')
  ) {
    return emptyDeniedDecision('NOT_FOUND', actorClearance, policy);
  } else if (isDetached) {
    const hasDetachedRead =
      constrained.actions.has('preview') || constrained.actions.has('download');
    if (!hasDetachedRead) {
      return emptyDeniedDecision('NOT_FOUND', actorClearance, policy);
    }
  }

  const isMutatingRequirement =
    required === 'write' ||
    required === 'share' ||
    MUTATING_ACL_ACTIONS.has(required as FileAclAction);
  if (isMutatingRequirement && node.location_read_only) {
    return {
      allowed: false,
      reason: 'READ_ONLY_MOUNT',
      node,
      version,
      accessibleViaRetention,
      effectiveActions: constrained.actions,
      effectiveTier: constrained.effectiveTier,
      watermark: constrained.watermark,
      watermarkText: null,
      policy,
      actorClearance,
      via,
      deniedBy: constrained.deniedBy,
    };
  }

  const primaryGrantSource =
    options.contextSourceType ??
    applicableGrants[0]?.sourceType ??
    (ownsResource ? 'ownership' : 'container');
  const watermarkText = constrained.watermark
    ? formatWatermarkText({
        displayName: actor.displayName ?? node.db_actor_display_name,
        login: actor.login,
        employeeNo: actor.employeeNo ?? node.db_actor_employee_no,
        source: primaryGrantSource,
      })
    : null;

  const allowed = satisfiesRequiredAccess(required, node, constrained.actions);
  const deniedBy: FileAccessDeniedBy | null = allowed
    ? null
    : constrained.deniedBy ?? {
        constraint:
          required === 'browse' && node.location_category === 'chat'
            ? 'chat_space_non_browsable'
            : 'no_grant_or_acl',
        reason:
          required === 'browse' && node.location_category === 'chat'
            ? '通讯附件区为受控系统区，不支持浏览目录列表，仅允许通过具体授权访问'
            : `缺少所需操作权限（${required}）`,
      };

  return {
    allowed,
    ...(allowed ? {} : { reason: 'FORBIDDEN' as const }),
    node,
    ...(version ? { version } : {}),
    accessibleViaRetention,
    effectiveActions: constrained.actions,
    effectiveTier: constrained.effectiveTier,
    watermark: constrained.watermark,
    watermarkText,
    policy,
    actorClearance,
    via,
    deniedBy,
  };
}

export async function explainResourceAccess(
  db: FileQueries,
  actor: FileActor,
  resourceId: string,
  versionId?: string | null
): Promise<FileAccessExplanation | null> {
  const decision = await authorize(
    db,
    actor,
    'read',
    { resourceId, versionId: versionId ?? null },
    { allowPinnedMetadataOnLatest: !versionId }
  );
  if (decision.reason === 'NOT_FOUND') return null;
  return {
    resourceId,
    versionId: versionId ?? decision.version?.id ?? decision.node?.current_version_id ?? null,
    allowed: decision.allowed,
    effectiveActions: [...decision.effectiveActions].filter((a) => ALL_FILE_ACL_ACTIONS.includes(a)),
    effectiveTier: decision.effectiveTier,
    watermark: decision.watermark,
    watermarkLabel: decision.watermarkText,
    policy: decision.policy,
    actorClearance: decision.actorClearance,
    via: decision.via,
    deniedBy: decision.deniedBy,
  };
}

function emptyDeniedDecision(
  reason: 'NOT_FOUND' | 'VERSION_GONE' | 'NOT_A_FILE',
  actorClearance: FileSensitivityLevel,
  policy: FileResourceSecurityPolicy = DEFAULT_POLICY
): AuthorizationDecision {
  return {
    allowed: false,
    reason,
    accessibleViaRetention: false,
    effectiveActions: new Set<FileAclAction>(),
    effectiveTier: 'full',
    watermark: false,
    watermarkText: null,
    policy,
    actorClearance,
    via: [],
    deniedBy:
      reason === 'NOT_FOUND'
        ? { constraint: 'trashed', reason: '资源不存在或已移入回收站' }
        : null,
  };
}
