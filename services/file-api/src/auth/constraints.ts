import type {
  FileAccessDeniedBy,
  FileAccessTier,
  FileAclAction,
  FileGrantSourceType,
  FileGrantSubjectType,
  FileResourceSecurityPolicy,
  FileSensitivityLevel,
} from '@swhi/system-contracts';

const SENSITIVITY_RANK: Record<FileSensitivityLevel, number> = {
  public: 0,
  internal: 1,
  controlled: 2,
};

const ACCESS_TIER_RANK: Record<FileAccessTier, number> = {
  full: 0,
  download_watermarked: 1,
  preview_only: 2,
  preview_only_timed: 3,
};

const SOURCE_LABELS: Record<FileGrantSourceType | 'container' | 'ownership', string> = {
  ownership: '本人文件',
  container: '空间访问',
  share: '来自分享',
  message: '来自通讯',
  submission: '专业提资',
  review: '校审流程',
  delivery: '正式交付',
};

const ARCHIVE_FROZEN_ACTIONS: readonly FileAclAction[] = ['upload', 'edit', 'delete', 'submit'];
const DELIVERY_FROZEN_ACTIONS: readonly FileAclAction[] = ['edit', 'delete'];

export function satisfiesSensitivityClearance(
  actorClearance: FileSensitivityLevel,
  resourceSensitivity: FileSensitivityLevel
): boolean {
  return SENSITIVITY_RANK[actorClearance] >= SENSITIVITY_RANK[resourceSensitivity];
}

export function strictestAccessTier(a: FileAccessTier, b: FileAccessTier): FileAccessTier {
  return ACCESS_TIER_RANK[a] >= ACCESS_TIER_RANK[b] ? a : b;
}

export function leastRestrictiveAccessTier(a: FileAccessTier, b: FileAccessTier): FileAccessTier {
  return ACCESS_TIER_RANK[a] <= ACCESS_TIER_RANK[b] ? a : b;
}

export function tierRequiresWatermark(tier: FileAccessTier): boolean {
  return tier !== 'full';
}

export function tierAllowsDownload(tier: FileAccessTier): boolean {
  return tier === 'full' || tier === 'download_watermarked';
}

export function defaultActionsForTier(tier: FileAccessTier): FileAclAction[] {
  return tierAllowsDownload(tier) ? ['preview', 'download'] : ['preview'];
}

/**
 * Chat / message grant actions per tier:
 * - `full`: allows preview, download, and reshare/forwarding (Option A)
 * - `download_watermarked`: allows preview & watermarked download, blocks reshare/forwarding
 * - `preview_only` / `preview_only_timed`: preview only with server watermark
 */
export function actionsForMessageGrantTier(tier: FileAccessTier): FileAclAction[] {
  if (tier === 'full') return ['preview', 'download', 'share'];
  return defaultActionsForTier(tier);
}

export function formatWatermarkText(params: {
  displayName?: string | null;
  login: string;
  employeeNo?: string | null;
  source?: FileGrantSourceType | 'container' | 'ownership';
  timestamp?: Date;
}): string {
  const identity = (params.displayName?.trim() || params.login.trim()).slice(0, 48);
  const badge = params.employeeNo?.trim()
    ? `${identity} (${params.employeeNo.trim().slice(0, 24)})`
    : `${identity} (${params.login.trim().slice(0, 32)})`;
  const ts = (params.timestamp ?? new Date()).toISOString().slice(0, 16).replace('T', ' ');
  const sourceLabel = SOURCE_LABELS[params.source ?? 'container'] ?? '受控访问';
  return `${badge} · ${ts} · ${sourceLabel}`;
}

/**
 * Determines whether granting access to (`subjectType`, `subjectId`) crosses outside
 * the owning project or department boundary when `noExternalShare = true`.
 */
export function isExternalGrantTarget(params: {
  locationCategory: string;
  resourceProjectId?: string | null;
  resourceDeptId?: string | null;
  subjectType: FileGrantSubjectType;
  subjectId: string;
  targetConversationProjectId?: string | null;
}): boolean {
  const {
    locationCategory,
    resourceProjectId,
    resourceDeptId,
    subjectType,
    subjectId,
    targetConversationProjectId,
  } = params;

  if (locationCategory === 'project' && resourceProjectId) {
    if (subjectType === 'project_role' && subjectId.startsWith(`${resourceProjectId}#`)) {
      return false;
    }
    if (
      subjectType === 'conversation' &&
      targetConversationProjectId &&
      targetConversationProjectId === resourceProjectId
    ) {
      return false;
    }
    return true;
  }

  if (locationCategory === 'department' && resourceDeptId) {
    if ((subjectType === 'dept' || subjectType === 'dept_lead') && subjectId === resourceDeptId) {
      return false;
    }
    return true;
  }

  // Personal / knowledge / chat resources marked `noExternalShare` block all share/message grants
  return true;
}

export interface MandatoryConstraintEvaluationInput {
  candidateActions: ReadonlySet<FileAclAction>;
  candidateTier: FileAccessTier;
  candidateWatermark: boolean;
  hasOwnershipOrContainerAccess: boolean;
  hasOnlyExternalGrantAccess: boolean;
  isOwnerOrManager: boolean;
  isArchivist: boolean;
  locationCategory: string;
  locationReadOnly: boolean;
  projectArchived: boolean;
  isFormalDelivery: boolean;
  policy: FileResourceSecurityPolicy;
  actorClearance: FileSensitivityLevel;
}

export interface MandatoryConstraintEvaluationResult {
  actions: Set<FileAclAction>;
  effectiveTier: FileAccessTier;
  watermark: boolean;
  deniedBy: FileAccessDeniedBy | null;
}

/**
 * Pure deterministic Mandatory Access Control (MAC) evaluator.
 * Intersects `(Ownership ∪ Container ∪ Grant)` candidate actions with top-priority constraints:
 * 1. Clearance ceiling (`actorClearance >= policy.sensitivityLevel`)
 * 2. Chat attachment space non-browsable boundary
 * 3. Live `noExternalShare` block on external share/message grants (Decision #2 safety net)
 * 4. Project archive / formal delivery immutability freeze
 * 5. Strictest-wins Access Tier (`max(grantTier, policy.maxAccessTier)`) & watermark enforcement
 */
export function evaluateMandatoryConstraints(
  input: MandatoryConstraintEvaluationInput
): MandatoryConstraintEvaluationResult {
  if (!satisfiesSensitivityClearance(input.actorClearance, input.policy.sensitivityLevel)) {
    return {
      actions: new Set<FileAclAction>(),
      effectiveTier: 'preview_only',
      watermark: true,
      deniedBy: {
        constraint: 'clearance',
        reason: `用户密级（${input.actorClearance}）低于资源敏感度（${input.policy.sensitivityLevel}）`,
      },
    };
  }

  const actions = new Set<FileAclAction>(input.candidateActions);

  // Chat attachment zone is non-browsable; access is strictly per-resource via owner or Grant
  if (input.locationCategory === 'chat') {
    actions.delete('browse');
  }

  // Live outbound restriction overrides previously issued external share/message grants
  if (
    input.policy.noExternalShare &&
    !input.hasOwnershipOrContainerAccess &&
    input.hasOnlyExternalGrantAccess
  ) {
    return {
      actions: new Set<FileAclAction>(),
      effectiveTier: 'preview_only',
      watermark: true,
      deniedBy: {
        constraint: 'external_share_blocked',
        reason: '该资源已标记为禁止外发，跨范围分享或通讯附件授权已被约束层拦截',
      },
    };
  }

  let deniedBy: FileAccessDeniedBy | null = null;

  if (input.projectArchived && !input.isArchivist) {
    for (const act of ARCHIVE_FROZEN_ACTIONS) {
      if (actions.delete(act)) {
        deniedBy = {
          constraint: 'project_archived',
          reason: '项目已归档，写操作已冻结',
        };
      }
    }
  }

  if (input.isFormalDelivery && !input.isOwnerOrManager) {
    for (const act of DELIVERY_FROZEN_ACTIONS) {
      actions.delete(act);
    }
  }

  if (input.locationReadOnly) {
    for (const act of [
      'upload',
      'edit',
      'delete',
      'share',
      'submit',
      'archive',
      'manage',
    ] as const) {
      actions.delete(act);
    }
  }

  // Owners and managers are not capped by resource maxAccessTier when managing their own files,
  // whereas all other viewers / grant recipients take strictest(candidateTier, policy.maxAccessTier).
  // Read-only viewers (without `edit`) on `controlled` sensitivity files automatically carry watermark.
  const controlledReadOnlyFloor: FileAccessTier =
    !input.isOwnerOrManager &&
    input.policy.sensitivityLevel === 'controlled' &&
    !actions.has('edit')
      ? 'download_watermarked'
      : 'full';

  const effectiveTier = input.isOwnerOrManager
    ? input.candidateTier
    : strictestAccessTier(
        strictestAccessTier(input.candidateTier, input.policy.maxAccessTier),
        controlledReadOnlyFloor
      );

  const watermark = input.isOwnerOrManager
    ? input.candidateWatermark
    : input.candidateWatermark || tierRequiresWatermark(effectiveTier);

  if (!tierAllowsDownload(effectiveTier) && !input.isOwnerOrManager) {
    const hadDownload = actions.delete('download');
    actions.delete('share');
    if (hadDownload && !deniedBy) {
      deniedBy = {
        constraint: 'access_tier',
        reason: `当前访问档位为「${effectiveTier}」，仅允许服务端水印预览，禁止下载原文件`,
      };
    }
  }

  return {
    actions,
    effectiveTier,
    watermark,
    deniedBy,
  };
}
