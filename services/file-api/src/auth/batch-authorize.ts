import type {
  FileAccessTier,
  FileAclAction,
  FileResourceSecurityPolicy,
  FileSensitivityLevel,
} from '@swhi/system-contracts';
import {
  type AncestorAclNode,
  baselineActionsForPermission,
  computeEffectiveAclActions,
  MUTATING_ACL_ACTIONS,
  type NodeAclRule,
} from './acl-evaluator.js';
import {
  type BatchLoadedAuthSnapshot,
  type BatchTreeNodeRow,
  loadBatchAuthSnapshot,
} from './batch-authorize-loader.js';
import {
  evaluateMandatoryConstraints,
  isExternalGrantTarget,
  leastRestrictiveAccessTier,
} from './constraints.js';
import { aclPrincipalMatchesActor, grantSubjectMatchesActor } from './principals.js';
import {
  type FileActor,
  type FileQueries,
  isLocationPermittedForActor,
  ownsPersonalOrChatNode,
  type RequiredNodeAccess,
  satisfiesRequiredAccess,
  type ScopedFileNode,
} from './scope.js';

export interface BatchAudienceAccessDecision {
  actorAllowed: boolean;
  sharedAllowed: boolean;
}

interface PrecomputedNodeChain {
  node: BatchTreeNodeRow;
  scopedNode: ScopedFileNode;
  ancestors: AncestorAclNode[];
  owningProjectId: string | null;
  owningProjectStatus: string | null;
  owningDeptId: string | null;
  policy: FileResourceSecurityPolicy;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function buildNodeChain(
  nodeId: string,
  treeById: ReadonlyMap<string, BatchTreeNodeRow>
): PrecomputedNodeChain | null {
  const node = treeById.get(nodeId);
  if (!node) return null;
  const ancestors: AncestorAclNode[] = [];
  let owningProjectId: string | null = null;
  let owningProjectStatus: string | null = null;
  let owningDeptId: string | null = null;
  const visited = new Set<string>();
  let cursor: BatchTreeNodeRow | undefined = node;
  let depth = 0;

  while (cursor && !visited.has(cursor.id)) {
    visited.add(cursor.id);
    ancestors.push({ id: cursor.id, depth, aclInherit: Boolean(cursor.acl_inherit) });
    if (!owningProjectId && cursor.root_project_id) {
      owningProjectId = cursor.root_project_id;
      owningProjectStatus = cursor.root_project_status;
    }
    if (!owningDeptId && cursor.root_dept_id) owningDeptId = cursor.root_dept_id;
    cursor = cursor.parent_id ? treeById.get(cursor.parent_id) : undefined;
    depth += 1;
  }

  const policy: FileResourceSecurityPolicy = {
    sensitivityLevel: node.sensitivity_level ?? 'internal',
    noExternalShare: Boolean(node.no_external_share),
    maxAccessTier: node.max_access_tier ?? 'full',
  };
  const scopedNode = {
    id: node.id,
    location_id: node.location_id,
    location_category: node.location_category,
    location_read_only: node.location_read_only,
    location_adapter_kind: node.location_adapter_kind,
    parent_id: node.parent_id,
    kind: node.kind,
    name: '',
    virtual_path: node.virtual_path,
    owner_login: node.owner_login,
    owner_user_id: node.owner_user_id,
    status: node.status,
    hidden_by_parent: node.hidden_by_parent,
    current_version_id: node.current_version_id,
    sensitivity_level: policy.sensitivityLevel,
    no_external_share: policy.noExternalShare,
    max_access_tier: policy.maxAccessTier,
  } as unknown as ScopedFileNode;

  return { node, scopedNode, ancestors, owningProjectId, owningProjectStatus, owningDeptId, policy };
}

function evaluateSingleNodeActor(
  snap: BatchLoadedAuthSnapshot,
  chain: PrecomputedNodeChain,
  actor: FileActor,
  required: RequiredNodeAccess
): boolean {
  const { node, scopedNode, ancestors, owningProjectId, owningProjectStatus, owningDeptId, policy } =
    chain;
  if (node.hidden_by_parent || node.status === 'trashed') return false;

  const actorRoles = Array.isArray(actor.roles) ? actor.roles : [];
  const actorClearance: FileSensitivityLevel =
    actor.clearanceLevel ?? snap.clearanceByUserId.get(actor.id) ?? 'controlled';
  const actorEnterpriseLogin = snap.enterpriseLoginByUserId.get(actor.id) ?? null;
  const activeMemberships = (snap.principalsByUserId.get(actor.id) ?? []).filter(
    (m) => m.principalType === 'conversation' || m.active !== false
  );
  const ledSubtree = snap.ledSubtreeByUser.get(actor.id) ?? new Set<string>();

  const isDetached = node.status === 'detached';
  const locationPermitted = isLocationPermittedForActor(node.location_category, actor);
  const isOwnerScoped = node.location_category === 'personal' || node.location_category === 'chat';
  const ownsResource = !isDetached && locationPermitted && ownsPersonalOrChatNode(scopedNode, actor);
  const membership =
    isDetached || isOwnerScoped || !locationPermitted
      ? null
      : actorRoles.includes('platform_admin')
        ? 'admin'
        : snap.resolveSpaceMembership(node.location_id, actor);
  const baseline =
    isDetached || !locationPermitted ? [] : baselineActionsForPermission(membership, ownsResource);

  const matchedRules: NodeAclRule[] = [];
  if (!isDetached) {
    const activeNonChatMemberships = activeMemberships.filter((m) => m.active !== false);
    for (const anc of ancestors) {
      for (const r of snap.aclsByNode.get(anc.id) ?? []) {
        if (
          aclPrincipalMatchesActor({
            rulePrincipalType: r.principal_type,
            rulePrincipalId: r.principal_id,
            actorId: actor.id,
            actorLogin: actor.login,
            actorEnterpriseLogin,
            actorRoles,
            memberships: activeNonChatMemberships,
            ledSubtreeDeptIds: ledSubtree,
          })
        ) {
          matchedRules.push({
            nodeId: r.node_id,
            principalType: r.principal_type,
            principalId: r.principal_id,
            effect: r.effect,
            actions: r.actions,
            inherit: r.inherit,
          });
        }
      }
    }
  }

  const containerAndOwnerActions =
    isDetached || !locationPermitted
      ? new Set<FileAclAction>()
      : computeEffectiveAclActions({
          spaceBaseline: baseline,
          ancestors,
          rules: matchedRules,
          isPersonalOwner: ownsResource,
          isSpaceAdmin: membership === 'admin',
          locationReadOnly: Boolean(node.location_read_only),
          directlyShared: false,
        });

  if (
    !isDetached &&
    locationPermitted &&
    node.location_category === 'department' &&
    owningDeptId &&
    ledSubtree.has(owningDeptId)
  ) {
    const explicitDenies = new Set<FileAclAction>();
    for (const r of matchedRules) {
      if (r.effect === 'deny') {
        for (const act of r.actions) explicitDenies.add(act);
      }
    }
    for (const readAct of ['browse', 'preview', 'download'] as const) {
      if (!explicitDenies.has(readAct)) containerAndOwnerActions.add(readAct);
    }
  }

  const applicableGrants = (snap.grantsByNode.get(node.id) ?? []).filter((g) => {
    const versionMatches =
      g.version_id === null ||
      (node.current_version_id !== null && g.version_id === node.current_version_id);
    if (!versionMatches) return false;
    if (g.subject_type === 'dept_lead' && ledSubtree.has(g.subject_id)) return true;
    return grantSubjectMatchesActor({
      subjectType: g.subject_type,
      subjectId: g.subject_id,
      sourceSeq: g.source_seq,
      actorId: actor.id,
      actorLogin: actor.login,
      actorEnterpriseLogin,
      actorRoles,
      memberships: activeMemberships,
      ledSubtreeDeptIds: ledSubtree,
    });
  });

  const directTargetDenies = new Set<FileAclAction>();
  for (const r of matchedRules) {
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
      (g.source_type === 'share' || g.source_type === 'message') &&
      isExternalGrantTarget({
        locationCategory: node.location_category,
        resourceProjectId: owningProjectId,
        resourceDeptId: owningDeptId,
        subjectType: g.subject_type,
        subjectId: g.subject_id,
        targetConversationProjectId: g.project_id,
      });
    if (!external) anyInternalGrant = true;
    if (!hasOwnershipOrContainerAccess) {
      candidateTier = leastRestrictiveAccessTier(candidateTier, g.access_tier);
      candidateWatermark = candidateWatermark && (g.watermark || g.access_tier !== 'full');
    }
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
    projectArchived: owningProjectStatus === 'archived',
    isFormalDelivery,
    policy,
    actorClearance,
  });

  if (isDetached) {
    constrained.actions.delete('browse');
    for (const mut of MUTATING_ACL_ACTIONS) constrained.actions.delete(mut);
    if (!constrained.actions.has('preview') && !constrained.actions.has('download')) {
      return false;
    }
  }

  const isMutating =
    required === 'write' ||
    required === 'share' ||
    MUTATING_ACL_ACTIONS.has(required as FileAclAction);
  if (isMutating && node.location_read_only) return false;

  return satisfiesRequiredAccess(required, scopedNode, constrained.actions);
}

/**
 * Evaluates `(Ownership ∪ Container ∪ Grant) ∩ Constraints` across `N` nodes and `M` actors
 * in a constant `O(1)` number of sequential SQL queries (5-6 queries total regardless of `N × M`),
 * reusing the exact same pure ACL + MAC evaluation functions as `authorize()`.
 */
export async function batchEvaluateAudienceNodeAccess(params: {
  db: FileQueries;
  nodeIds: readonly string[];
  primaryActor: FileActor;
  peerActors?: readonly FileActor[];
  requiredAccess?: RequiredNodeAccess;
  peerRequiredAccess?: RequiredNodeAccess;
}): Promise<Map<string, BatchAudienceAccessDecision>> {
  const {
    db,
    primaryActor,
    peerActors = [],
    requiredAccess = 'read',
    peerRequiredAccess = requiredAccess,
  } = params;
  const uniqueNodeIds = [...new Set(params.nodeIds.filter((id) => UUID_RE.test(id)))];
  const decisions = new Map<string, BatchAudienceAccessDecision>();
  if (uniqueNodeIds.length === 0) return decisions;

  const snap = await loadBatchAuthSnapshot(db, uniqueNodeIds, [primaryActor, ...peerActors]);
  if (!snap) {
    for (const id of uniqueNodeIds) {
      decisions.set(id, { actorAllowed: false, sharedAllowed: false });
    }
    return decisions;
  }

  for (const nodeId of uniqueNodeIds) {
    const chain = buildNodeChain(nodeId, snap.treeById);
    if (!chain || !evaluateSingleNodeActor(snap, chain, primaryActor, requiredAccess)) {
      decisions.set(nodeId, { actorAllowed: false, sharedAllowed: false });
      continue;
    }
    let sharedAllowed = true;
    for (const peer of peerActors) {
      if (!evaluateSingleNodeActor(snap, chain, peer, peerRequiredAccess)) {
        sharedAllowed = false;
        break;
      }
    }
    decisions.set(nodeId, { actorAllowed: true, sharedAllowed });
  }

  return decisions;
}
