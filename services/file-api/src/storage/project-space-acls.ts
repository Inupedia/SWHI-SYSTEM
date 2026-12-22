import type {
  FilePrincipalSyncRecord,
  ProjectFileSpaceStatus,
} from '@swhi/system-contracts';
import type { PoolClient } from 'pg';
import {
  buildProjectRolePrincipalId,
  syncPrincipalMemberships,
} from '../auth/principals.js';
import { ACL_ROLE_PRESETS, type FileActor } from '../auth/scope.js';

export interface ProjectMemberRoleAssignment {
  userId: string;
  roles?: ReadonlyArray<'member' | 'lead' | 'design_chief' | 'checker' | 'reviewer' | 'approver'>;
  disciplines?: readonly string[];
}

const ARCHIVED_MUTATING_ACTIONS = ['upload', 'edit', 'delete'] as const;

export async function applyProjectSpaceRebacAcls(
  db: PoolClient,
  params: {
    projectId: string;
    rootNodeId: string;
    status: ProjectFileSpaceStatus;
    actor: FileActor;
    memberUserIds?: readonly string[];
    memberRoles?: readonly ProjectMemberRoleAssignment[];
    isolateMembers?: boolean;
    categoryNodes: Readonly<Record<string, string>>;
    disciplineNodes: Readonly<Record<string, string>>;
  }
): Promise<void> {
  const { projectId, rootNodeId, status, actor, categoryNodes, disciplineNodes } = params;

  const principalTuples: FilePrincipalSyncRecord[] = [
    {
      principalType: 'project_role',
      principalId: buildProjectRolePrincipalId(projectId, 'lead'),
      userId: actor.id,
      visibleFromSeq: 0,
      active: true,
    },
    {
      principalType: 'project_role',
      principalId: buildProjectRolePrincipalId(projectId, 'member'),
      userId: actor.id,
      visibleFromSeq: 0,
      active: true,
    },
  ];

  for (const rawMemberId of params.memberUserIds ?? []) {
    const memberId = rawMemberId.trim();
    if (!memberId) continue;
    principalTuples.push({
      principalType: 'project_role',
      principalId: buildProjectRolePrincipalId(projectId, 'member'),
      userId: memberId,
      visibleFromSeq: 0,
      active: true,
    });
  }

  for (const assignment of params.memberRoles ?? []) {
    const uid = assignment.userId.trim();
    if (!uid) continue;
    principalTuples.push({
      principalType: 'project_role',
      principalId: buildProjectRolePrincipalId(projectId, 'member'),
      userId: uid,
      visibleFromSeq: 0,
      active: true,
    });
    for (const r of assignment.roles ?? []) {
      principalTuples.push({
        principalType: 'project_role',
        principalId: buildProjectRolePrincipalId(projectId, r),
        userId: uid,
        visibleFromSeq: 0,
        active: true,
      });
    }
    for (const rawDiscipline of assignment.disciplines ?? []) {
      const cleanDisc = rawDiscipline.trim();
      if (!cleanDisc) continue;
      principalTuples.push({
        principalType: 'project_role',
        principalId: buildProjectRolePrincipalId(projectId, `discipline:${cleanDisc}`),
        userId: uid,
        visibleFromSeq: 0,
        active: true,
      });
    }
  }
  await syncPrincipalMemberships(db, principalTuples);

  const shouldBreakRootInheritance = params.isolateMembers ?? true;
  await db.query(`UPDATE fs_nodes SET acl_inherit = $2 WHERE id = $1`, [
    rootNodeId,
    !shouldBreakRootInheritance,
  ]);

  const upsertRoleAcl = async (
    nodeId: string,
    principalType: 'user' | 'role' | 'org_role' | 'project_role',
    principalId: string,
    actions: readonly string[],
    inherit = true
  ) => {
    await db.query(
      `INSERT INTO fs_node_acls (node_id, principal_type, principal_id, effect, actions, inherit, created_by_user_id)
       VALUES ($1, $2, $3, 'allow', $4::text[], $5, $6::uuid)
       ON CONFLICT (node_id, principal_type, principal_id, effect)
       DO UPDATE SET actions = EXCLUDED.actions, inherit = EXCLUDED.inherit, updated_at = now()`,
      [nodeId, principalType, principalId, actions, inherit, actor.id]
    );
  };

  await upsertRoleAcl(rootNodeId, 'user', actor.id, ACL_ROLE_PRESETS.lead, true);
  await upsertRoleAcl(
    rootNodeId,
    'project_role',
    buildProjectRolePrincipalId(projectId, 'lead'),
    ACL_ROLE_PRESETS.lead,
    true
  );
  await upsertRoleAcl(
    rootNodeId,
    'project_role',
    buildProjectRolePrincipalId(projectId, 'design_chief'),
    ACL_ROLE_PRESETS.lead,
    true
  );
  await upsertRoleAcl(
    rootNodeId,
    'project_role',
    buildProjectRolePrincipalId(projectId, 'member'),
    ACL_ROLE_PRESETS.viewer,
    true
  );

  for (const catKey of ['basic_data', 'design'] as const) {
    const catNodeId = categoryNodes[catKey];
    if (catNodeId) {
      await upsertRoleAcl(
        catNodeId,
        'project_role',
        buildProjectRolePrincipalId(projectId, 'member'),
        ACL_ROLE_PRESETS.submitter,
        false
      );
    }
  }

  for (const [disc, discNodeId] of Object.entries(disciplineNodes)) {
    await upsertRoleAcl(
      discNodeId,
      'project_role',
      buildProjectRolePrincipalId(projectId, `discipline:${disc}`),
      [...ACL_ROLE_PRESETS.submitter, 'delete'],
      true
    );
  }

  if (categoryNodes.submission) {
    await upsertRoleAcl(
      categoryNodes.submission,
      'project_role',
      buildProjectRolePrincipalId(projectId, 'member'),
      ACL_ROLE_PRESETS.submitter,
      true
    );
  }

  if (categoryNodes.review) {
    for (const reviewRole of ['checker', 'reviewer', 'approver'] as const) {
      await upsertRoleAcl(
        categoryNodes.review,
        'project_role',
        buildProjectRolePrincipalId(projectId, reviewRole),
        ACL_ROLE_PRESETS.submitter,
        true
      );
    }
  }

  if (categoryNodes.archive) {
    await upsertRoleAcl(
      categoryNodes.archive,
      'org_role',
      'archivist',
      ['browse', 'preview', 'download', 'upload', 'archive', 'manage'],
      true
    );
  }

  if (status === 'archived') {
    await db.query(
      `INSERT INTO fs_node_acls (node_id, principal_type, principal_id, effect, actions, inherit, created_by_user_id)
       VALUES ($1, 'role', 'employee', 'deny', $2::text[], true, $3::uuid)
       ON CONFLICT (node_id, principal_type, principal_id, effect)
       DO UPDATE SET actions = EXCLUDED.actions, inherit = true, updated_at = now()`,
      [rootNodeId, [...ARCHIVED_MUTATING_ACTIONS], actor.id]
    );
  } else {
    await db.query(
      `DELETE FROM fs_node_acls
       WHERE node_id = $1 AND principal_type = 'role' AND principal_id = 'employee' AND effect = 'deny'`,
      [rootNodeId]
    );
  }
}
