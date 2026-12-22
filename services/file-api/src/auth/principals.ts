import type {
  FileAclPrincipalType,
  FileDepartmentSyncRecord,
  FileGrantSubjectType,
  FilePrincipalSyncRecord,
} from '@swhi/system-contracts';
import type { Pool, PoolClient } from 'pg';

type DbQueryable = Pick<Pool | PoolClient, 'query'>;

export interface ActivePrincipalMembership {
  principalType: Exclude<FileGrantSubjectType, 'user'>;
  principalId: string;
  visibleFromSeq: number;
}

export function buildProjectRolePrincipalId(
  projectId: string,
  roleOrDiscipline:
    | 'member'
    | 'lead'
    | 'design_chief'
    | 'checker'
    | 'reviewer'
    | 'approver'
    | `discipline:${string}`
): string {
  return `${projectId.trim()}#${roleOrDiscipline}`;
}

/**
 * Checks whether an ACL rule (`principalType`, `principalId`) matches the actor,
 * including `role`/`org_role` normalization, `dept_lead` satisfying `dept`,
 * and project `#lead`/`#design_chief` implicitly satisfying `#member`.
 */
export function aclPrincipalMatchesActor(params: {
  rulePrincipalType: FileAclPrincipalType;
  rulePrincipalId: string;
  actorId: string;
  actorLogin: string;
  actorRoles: readonly string[];
  memberships: readonly ActivePrincipalMembership[];
  ledSubtreeDeptIds?: ReadonlySet<string>;
}): boolean {
  const { rulePrincipalType, rulePrincipalId, actorId, actorLogin, actorRoles, memberships } =
    params;

  if (rulePrincipalType === 'user') {
    return rulePrincipalId === actorId || rulePrincipalId === actorLogin;
  }

  if (rulePrincipalType === 'role' || rulePrincipalType === 'org_role') {
    if (actorRoles.includes(rulePrincipalId)) return true;
    return memberships.some(
      (m) =>
        (m.principalType === 'org_role' || m.principalType === 'role') &&
        m.principalId === rulePrincipalId
    );
  }

  if (rulePrincipalType === 'dept') {
    return memberships.some(
      (m) =>
        (m.principalType === 'dept' || m.principalType === 'dept_lead') &&
        m.principalId === rulePrincipalId
    );
  }

  if (rulePrincipalType === 'dept_lead') {
    return memberships.some(
      (m) => m.principalType === 'dept_lead' && m.principalId === rulePrincipalId
    );
  }

  if (rulePrincipalType === 'project_role') {
    if (
      memberships.some(
        (m) => m.principalType === 'project_role' && m.principalId === rulePrincipalId
      )
    ) {
      return true;
    }
    // Project lead / design_chief implicitly satisfies #member on the same project
    if (rulePrincipalId.endsWith('#member')) {
      const projectId = rulePrincipalId.slice(0, -'#member'.length);
      return memberships.some(
        (m) =>
          m.principalType === 'project_role' &&
          (m.principalId === `${projectId}#lead` || m.principalId === `${projectId}#design_chief`)
      );
    }
  }

  return false;
}

/**
 * Checks whether a contextual Grant (`subjectType`, `subjectId`, `sourceSeq`) applies to the actor,
 * enforcing post-join conversation truncation (`sourceSeq >= member.visibleFromSeq`).
 */
export function grantSubjectMatchesActor(params: {
  subjectType: FileGrantSubjectType;
  subjectId: string;
  sourceSeq?: number | null;
  actorId: string;
  actorLogin: string;
  actorRoles: readonly string[];
  memberships: readonly ActivePrincipalMembership[];
  ledSubtreeDeptIds?: ReadonlySet<string>;
}): boolean {
  if (params.subjectType === 'conversation') {
    const convMember = params.memberships.find(
      (m) => m.principalType === 'conversation' && m.principalId === params.subjectId
    );
    if (!convMember) return false;
    if (params.sourceSeq != null && params.sourceSeq < convMember.visibleFromSeq) {
      return false;
    }
    return true;
  }

  return aclPrincipalMatchesActor({
    rulePrincipalType: params.subjectType,
    rulePrincipalId: params.subjectId,
    actorId: params.actorId,
    actorLogin: params.actorLogin,
    actorRoles: params.actorRoles,
    memberships: params.memberships,
    ledSubtreeDeptIds: params.ledSubtreeDeptIds,
  });
}

/**
 * Reusable SQL CTE resolving all descendant department IDs (inclusive) led by `userIdParam`.
 * Decision #4: Department leads inherit read-only visibility downward across child departments;
 * ordinary department members do NOT inherit downward.
 */
export function ledDepartmentSubtreeCteSql(cteName: string, userIdParam: string): string {
  return `${cteName} AS (
    SELECT pm.principal_id AS dept_id
    FROM fs_principal_members pm
    WHERE pm.user_id = ${userIdParam}::uuid
      AND pm.principal_type = 'dept_lead'
      AND pm.valid_to IS NULL
    UNION
    SELECT child.dept_id
    FROM fs_departments child
    JOIN ${cteName} parent ON child.parent_id = parent.dept_id
  )`;
}

/**
 * SQL predicate matching an `fs_node_acls` row (`alias`) against `userIdParam`, `loginParam`,
 * `rolesParam`, active `fs_principal_members`, and `ledDeptsCte`.
 * Always casts UUID-typed `userIdParam` to `::text` when comparing against TEXT `principal_id`.
 */
export function nodeAclMatchSql(params: {
  alias: string;
  userIdParam: string;
  loginParam: string;
  rolesParam: string;
}): string {
  const { alias: a, userIdParam: uid, loginParam: login, rolesParam: roles } = params;
  return `(
    (${a}.principal_type = 'user' AND (${a}.principal_id = ${uid}::text OR ${a}.principal_id = ${login}))
    OR (${a}.principal_type IN ('role', 'org_role') AND (
      ${a}.principal_id = ANY(${roles}::text[])
      OR EXISTS (
        SELECT 1 FROM fs_principal_members pm
        WHERE pm.user_id = ${uid}::uuid
          AND pm.principal_type = 'org_role'
          AND pm.principal_id = ${a}.principal_id
          AND pm.valid_to IS NULL
      )
    ))
    OR (${a}.principal_type = 'dept' AND EXISTS (
      SELECT 1 FROM fs_principal_members pm
      WHERE pm.user_id = ${uid}::uuid
        AND pm.principal_type IN ('dept', 'dept_lead')
        AND pm.principal_id = ${a}.principal_id
        AND pm.valid_to IS NULL
    ))
    OR (${a}.principal_type = 'dept_lead' AND EXISTS (
      SELECT 1 FROM fs_principal_members pm
      WHERE pm.user_id = ${uid}::uuid
        AND pm.principal_type = 'dept_lead'
        AND pm.principal_id = ${a}.principal_id
        AND pm.valid_to IS NULL
    ))
    OR (${a}.principal_type = 'project_role' AND EXISTS (
      SELECT 1 FROM fs_principal_members pm
      WHERE pm.user_id = ${uid}::uuid
        AND pm.principal_type = 'project_role'
        AND pm.valid_to IS NULL
        AND (
          pm.principal_id = ${a}.principal_id
          OR (
            right(${a}.principal_id, 7) = '#member'
            AND pm.principal_id IN (
              left(${a}.principal_id, length(${a}.principal_id) - 7) || '#lead',
              left(${a}.principal_id, length(${a}.principal_id) - 7) || '#design_chief'
            )
          )
        )
    ))
  )`;
}

/**
 * SQL predicate matching an active, non-expired `fs_grants` row (`alias`) against the actor,
 * enforcing conversation `visible_from_seq` truncation on chat attachment grants.
 */
export function activeGrantSubjectMatchSql(params: {
  alias: string;
  userIdParam: string;
  loginParam?: string;
  rolesParam?: string;
  ledDeptsCte?: string;
}): string {
  const { alias: g, userIdParam: uid, loginParam, rolesParam, ledDeptsCte } = params;
  const userMatch = loginParam
    ? `(${g}.subject_id = ${uid}::text OR ${g}.subject_id = ${loginParam})`
    : `${g}.subject_id = ${uid}::text`;
  const roleArrayMatch = rolesParam ? `${g}.subject_id = ANY(${rolesParam}::text[]) OR ` : '';
  const deptLeadMatch = ledDeptsCte
    ? `${g}.subject_id IN (SELECT dept_id FROM ${ledDeptsCte})`
    : `EXISTS (
        SELECT 1 FROM fs_principal_members pm
        WHERE pm.user_id = ${uid}::uuid
          AND pm.principal_type = 'dept_lead'
          AND pm.principal_id = ${g}.subject_id
          AND pm.valid_to IS NULL
      )`;

  return `${g}.revoked_at IS NULL
    AND (${g}.expires_at IS NULL OR ${g}.expires_at > now())
    AND (
      (${g}.subject_type = 'user' AND ${userMatch})
      OR (${g}.subject_type IN ('role', 'org_role') AND (
        ${roleArrayMatch}EXISTS (
          SELECT 1 FROM fs_principal_members pm
          WHERE pm.user_id = ${uid}::uuid
            AND pm.principal_type = 'org_role'
            AND pm.principal_id = ${g}.subject_id
            AND pm.valid_to IS NULL
        )
      ))
      OR (${g}.subject_type = 'dept' AND EXISTS (
        SELECT 1 FROM fs_principal_members pm
        WHERE pm.user_id = ${uid}::uuid
          AND pm.principal_type IN ('dept', 'dept_lead')
          AND pm.principal_id = ${g}.subject_id
          AND pm.valid_to IS NULL
      ))
      OR (${g}.subject_type = 'dept_lead' AND ${deptLeadMatch})
      OR (${g}.subject_type = 'project_role' AND EXISTS (
        SELECT 1 FROM fs_principal_members pm
        WHERE pm.user_id = ${uid}::uuid
          AND pm.principal_type = 'project_role'
          AND pm.valid_to IS NULL
          AND (
            pm.principal_id = ${g}.subject_id
            OR (
              right(${g}.subject_id, 7) = '#member'
              AND pm.principal_id IN (
                left(${g}.subject_id, length(${g}.subject_id) - 7) || '#lead',
                left(${g}.subject_id, length(${g}.subject_id) - 7) || '#design_chief'
              )
            )
          )
      ))
      OR (${g}.subject_type = 'conversation' AND EXISTS (
        SELECT 1 FROM fs_principal_members pm
        WHERE pm.user_id = ${uid}::uuid
          AND pm.principal_type = 'conversation'
          AND pm.principal_id = ${g}.subject_id
          AND pm.valid_to IS NULL
          AND (${g}.source_seq IS NULL OR ${g}.source_seq >= pm.visible_from_seq)
      ))
    )`;
}

export async function syncPrincipalMemberships(
  db: DbQueryable,
  records: readonly FilePrincipalSyncRecord[]
): Promise<number> {
  let updated = 0;
  for (const rec of records) {
    if (rec.active) {
      await db.query(
        `INSERT INTO fs_principal_members
           (principal_type, principal_id, user_id, visible_from_seq, valid_from, valid_to, metadata, updated_at)
         VALUES ($1, $2, $3::uuid, $4, now(), NULL, $5::jsonb, now())
         ON CONFLICT (principal_type, principal_id, user_id)
         DO UPDATE SET
           visible_from_seq = CASE
             WHEN fs_principal_members.valid_to IS NOT NULL THEN EXCLUDED.visible_from_seq
             ELSE GREATEST(fs_principal_members.visible_from_seq, EXCLUDED.visible_from_seq)
           END,
           valid_from = CASE
             WHEN fs_principal_members.valid_to IS NOT NULL THEN now()
             ELSE fs_principal_members.valid_from
           END,
           valid_to = NULL,
           metadata = COALESCE(EXCLUDED.metadata, fs_principal_members.metadata),
           updated_at = now()`,
        [
          rec.principalType,
          rec.principalId,
          rec.userId,
          rec.visibleFromSeq ?? 0,
          JSON.stringify(rec.metadata ?? {}),
        ]
      );
    } else {
      await db.query(
        `UPDATE fs_principal_members
         SET valid_to = COALESCE(valid_to, now()), updated_at = now()
         WHERE principal_type = $1 AND principal_id = $2 AND user_id = $3::uuid`,
        [rec.principalType, rec.principalId, rec.userId]
      );
    }
    updated += 1;
  }
  return updated;
}

export async function syncDepartmentsHierarchy(
  db: DbQueryable,
  departments: readonly FileDepartmentSyncRecord[]
): Promise<number> {
  // Insert departments first with NULL parent_id, then wire parent_id so arbitrary input ordering succeeds
  for (const dept of departments) {
    await db.query(
      `INSERT INTO fs_departments (dept_id, name, parent_id, updated_at)
       VALUES ($1, $2, NULL, now())
       ON CONFLICT (dept_id) DO UPDATE SET name = EXCLUDED.name, updated_at = now()`,
      [dept.deptId, dept.name]
    );
  }
  for (const dept of departments) {
    await db.query(
      `UPDATE fs_departments SET parent_id = $2, updated_at = now() WHERE dept_id = $1`,
      [dept.deptId, dept.parentId ?? null]
    );
    if (dept.leaderUserIds) {
      await db.query(
        `UPDATE fs_principal_members
         SET valid_to = COALESCE(valid_to, now()), updated_at = now()
         WHERE principal_type = 'dept_lead'
           AND principal_id = $1
           AND NOT (user_id = ANY($2::uuid[]))`,
        [dept.deptId, dept.leaderUserIds]
      );
      for (const leaderId of dept.leaderUserIds) {
        await syncPrincipalMemberships(db, [
          {
            principalType: 'dept_lead',
            principalId: dept.deptId,
            userId: leaderId,
            visibleFromSeq: 0,
            active: true,
          },
        ]);
      }
    }
  }
  return departments.length;
}
