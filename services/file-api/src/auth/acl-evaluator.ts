import type { FileAclAction, FileAclPrincipalType } from '@swhi/system-contracts';

export type LocationPermission = 'none' | 'traverse' | 'read' | 'write' | 'admin';

export const ALL_FILE_ACL_ACTIONS: readonly FileAclAction[] = [
  'browse',
  'preview',
  'download',
  'upload',
  'edit',
  'delete',
  'share',
  'submit',
  'archive',
  'manage',
] as const;

export const MUTATING_ACL_ACTIONS: ReadonlySet<FileAclAction> = new Set([
  'upload',
  'edit',
  'delete',
  'share',
  'submit',
  'archive',
  'manage',
]);

const READ_ACTIONS: readonly FileAclAction[] = ['browse', 'preview', 'download'];

export interface AncestorAclNode {
  id: string;
  depth: number;
  aclInherit: boolean;
}

export interface NodeAclRule {
  nodeId: string;
  principalType: FileAclPrincipalType;
  principalId: string;
  effect: 'allow' | 'deny';
  actions: FileAclAction[];
  inherit: boolean;
}

export function baselineActionsForPermission(
  permission: LocationPermission | null | undefined,
  ownsPersonal: boolean
): FileAclAction[] {
  if (ownsPersonal || permission === 'admin') {
    return [...ALL_FILE_ACL_ACTIONS];
  }
  if (permission === 'write') {
    return ['browse', 'preview', 'download', 'upload', 'edit', 'delete', 'share', 'submit'];
  }
  if (permission === 'read') {
    return ['browse', 'preview', 'download'];
  }
  return [];
}

/**
 * Pure deterministic directory ACL evaluator with inheritance, break-inheritance boundaries,
 * descendant overrides, and fail-closed `deny > allow` precedence at every depth.
 */
export function computeEffectiveAclActions(params: {
  spaceBaseline: readonly FileAclAction[];
  ancestors: readonly AncestorAclNode[];
  rules: readonly NodeAclRule[];
  isPersonalOwner: boolean;
  isSpaceAdmin: boolean;
  locationReadOnly: boolean;
  directlyShared: boolean;
}): Set<FileAclAction> {
  const allowed = new Set<FileAclAction>(params.spaceBaseline);

  const ordered = [...params.ancestors].sort((a, b) => b.depth - a.depth);
  const rulesByNode = new Map<string, NodeAclRule[]>();
  for (const rule of params.rules) {
    const bucket = rulesByNode.get(rule.nodeId);
    if (bucket) bucket.push(rule);
    else rulesByNode.set(rule.nodeId, [rule]);
  }

  const deniedDirectlyOnTarget = new Set<FileAclAction>();

  for (const ancestor of ordered) {
    if (!ancestor.aclInherit && !params.isPersonalOwner && !params.isSpaceAdmin) {
      allowed.clear();
    }
    const nodeRules = (rulesByNode.get(ancestor.id) ?? []).filter(
      (rule) => ancestor.depth === 0 || rule.inherit
    );
    for (const rule of nodeRules) {
      if (rule.effect !== 'allow') continue;
      for (const action of rule.actions) allowed.add(action);
    }
    for (const rule of nodeRules) {
      if (rule.effect !== 'deny') continue;
      for (const action of rule.actions) {
        allowed.delete(action);
        if (ancestor.depth === 0) deniedDirectlyOnTarget.add(action);
      }
    }
  }

  if (params.isPersonalOwner || params.isSpaceAdmin) {
    allowed.add('manage');
  }

  if (params.directlyShared) {
    for (const action of READ_ACTIONS) {
      if (!deniedDirectlyOnTarget.has(action)) {
        allowed.add(action);
      }
    }
  }

  if (params.locationReadOnly) {
    for (const action of MUTATING_ACL_ACTIONS) {
      allowed.delete(action);
    }
  }

  return allowed;
}
