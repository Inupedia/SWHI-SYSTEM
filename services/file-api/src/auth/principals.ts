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
  visibleUntilSeq?: number | null;
  active?: boolean;
  retainedWindows?: ReadonlyArray<{ fromSeq: number; untilSeq: number }>;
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
 * Checks whether an ACL rule matches the actor (`role`/`org_role` normalization,
 * `dept_lead` -> `dept`, and project `#lead`/`#design_chief` -> `#member`).
 */
export function aclPrincipalMatchesActor(params: {
  rulePrincipalType: FileAclPrincipalType;
  rulePrincipalId: string;
  actorId: string;
  actorLogin: string;
  actorEnterpriseLogin?: string | null;
  actorRoles: readonly string[];
  memberships: readonly ActivePrincipalMembership[];
  ledSubtreeDeptIds?: ReadonlySet<string>;
}): boolean {
  const {
    rulePrincipalType,
    rulePrincipalId,
    actorId,
    actorLogin,
    actorEnterpriseLogin,
    actorRoles,
    memberships,
  } = params;

  if (rulePrincipalType === 'user') {
    if (rulePrincipalId === actorId || rulePrincipalId === actorLogin) return true;
    if (
      actorEnterpriseLogin &&
      actorEnterpriseLogin.trim().toLowerCase() === rulePrincipalId.trim().toLowerCase()
    ) {
      return true;
    }
    return false;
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
 * Checks whether a contextual Grant applies to the actor, enforcing conversation
 * tenure windows (`visibleFromSeq`, `visibleUntilSeq`, `retainedWindows`).
 */
export function grantSubjectMatchesActor(params: {
  subjectType: FileGrantSubjectType;
  subjectId: string;
  sourceSeq?: number | null;
  actorId: string;
  actorLogin: string;
  actorEnterpriseLogin?: string | null;
  actorRoles: readonly string[];
  memberships: readonly ActivePrincipalMembership[];
  ledSubtreeDeptIds?: ReadonlySet<string>;
}): boolean {
  if (params.subjectType === 'conversation') {
    const convMember = params.memberships.find(
      (m) => m.principalType === 'conversation' && m.principalId === params.subjectId
    );
    if (!convMember) return false;
    const isActive = convMember.active !== false;
    if (isActive && (params.sourceSeq == null || params.sourceSeq >= convMember.visibleFromSeq)) {
      return true;
    }
    if (
      !isActive &&
      convMember.visibleUntilSeq != null &&
      params.sourceSeq != null &&
      params.sourceSeq >= convMember.visibleFromSeq &&
      params.sourceSeq <= convMember.visibleUntilSeq
    ) {
      return true;
    }
    if (
      params.sourceSeq != null &&
      Array.isArray(convMember.retainedWindows) &&
      convMember.retainedWindows.some(
        (w) => params.sourceSeq! >= w.fromSeq && params.sourceSeq! <= w.untilSeq
      )
    ) {
      return true;
    }
    return false;
  }

  return aclPrincipalMatchesActor({
    rulePrincipalType: params.subjectType,
    rulePrincipalId: params.subjectId,
    actorId: params.actorId,
    actorLogin: params.actorLogin,
    actorEnterpriseLogin: params.actorEnterpriseLogin,
    actorRoles: params.actorRoles,
    memberships: params.memberships,
    ledSubtreeDeptIds: params.ledSubtreeDeptIds,
  });
}

/** SQL CTE resolving all descendant department IDs (inclusive) led by `userIdParam`. */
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

/** SQL predicate matching an `fs_node_acls` row (`alias`) against the actor. */
export function nodeAclMatchSql(params: {
  alias: string;
  userIdParam: string;
  loginParam: string;
  rolesParam?: string;
}): string {
  const { alias: a, userIdParam: uid, loginParam: login, rolesParam: roles } = params;
  const roleDirectMatchSql = roles
    ? `${a}.principal_id = ANY(${roles}::text[])`
    : `(EXISTS (
        SELECT 1 FROM (
          SELECT bs.user_roles
          FROM fs_business_sessions bs
          WHERE bs.user_id = ${uid}::uuid
          ORDER BY bs.created_at DESC
          LIMIT 1
        ) latest_bs, jsonb_array_elements_text(latest_bs.user_roles) sr(val)
        WHERE sr.val = ${a}.principal_id
      ) OR EXISTS (
        SELECT 1 FROM fs_platform_users pu, jsonb_array_elements_text(pu.user_roles) ur(val)
        WHERE pu.platform_user_id = ${uid}::text AND ur.val = ${a}.principal_id
      ))`;
  return `(
    (${a}.principal_type = 'user' AND (
      ${a}.principal_id = ${uid}::text
      OR ${a}.principal_id = ${login}
      OR EXISTS (
        SELECT 1 FROM fs_platform_users pu
        WHERE pu.platform_user_id = ${uid}::text
          AND pu.enterprise_login IS NOT NULL
          AND lower(pu.enterprise_login) = lower(${a}.principal_id)
      )
    ))
    OR (${a}.principal_type IN ('role', 'org_role') AND (
      ${roleDirectMatchSql}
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

/** SQL predicate matching an active, non-expired `fs_grants` row (`alias`) against the actor. */
export function activeGrantSubjectMatchSql(params: {
  alias: string;
  userIdParam: string;
  loginParam?: string;
  rolesParam?: string;
  ledDeptsCte?: string;
}): string {
  const { alias: g, userIdParam: uid, loginParam, rolesParam, ledDeptsCte } = params;
  const enterpriseUserMatch = `EXISTS (
    SELECT 1 FROM fs_platform_users pu
    WHERE pu.platform_user_id = ${uid}::text
      AND pu.enterprise_login IS NOT NULL
      AND lower(pu.enterprise_login) = lower(${g}.subject_id)
  )`;
  const userMatch = loginParam
    ? `(${g}.subject_id = ${uid}::text OR ${g}.subject_id = ${loginParam} OR ${enterpriseUserMatch})`
    : `(${g}.subject_id = ${uid}::text OR ${enterpriseUserMatch})`;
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
          AND (
            (pm.valid_to IS NULL AND (${g}.source_seq IS NULL OR ${g}.source_seq >= pm.visible_from_seq))
            OR (
              pm.valid_to IS NOT NULL
              AND pm.visible_until_seq IS NOT NULL
              AND ${g}.source_seq IS NOT NULL
              AND ${g}.source_seq >= pm.visible_from_seq
              AND ${g}.source_seq <= pm.visible_until_seq
            )
            OR (
              ${g}.source_seq IS NOT NULL
              AND jsonb_typeof(pm.metadata->'retainedWindows') = 'array'
              AND EXISTS (
                SELECT 1
                FROM jsonb_array_elements(pm.metadata->'retainedWindows') w
                WHERE ${g}.source_seq >= COALESCE((w->>'fromSeq')::bigint, 0)
                  AND ${g}.source_seq <= COALESCE((w->>'untilSeq')::bigint, -1)
              )
            )
          )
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
           (principal_type, principal_id, user_id, visible_from_seq, visible_until_seq, valid_from, valid_to, metadata, updated_at)
         VALUES ($1, $2, $3::uuid, $4, NULL, now(), NULL, $5::jsonb, now())
         ON CONFLICT (principal_type, principal_id, user_id)
         DO UPDATE SET
           metadata = CASE
             WHEN fs_principal_members.principal_type = 'conversation'
               AND fs_principal_members.valid_to IS NOT NULL
               AND fs_principal_members.visible_until_seq IS NOT NULL
               AND fs_principal_members.visible_until_seq >= fs_principal_members.visible_from_seq
             THEN jsonb_set(
               COALESCE(fs_principal_members.metadata, '{}'::jsonb) || COALESCE(EXCLUDED.metadata, '{}'::jsonb),
               '{retainedWindows}',
               COALESCE(
                 CASE WHEN jsonb_typeof(fs_principal_members.metadata->'retainedWindows') = 'array'
                   THEN fs_principal_members.metadata->'retainedWindows'
                   ELSE '[]'::jsonb
                 END,
                 '[]'::jsonb
               ) || jsonb_build_array(jsonb_build_object(
                 'fromSeq', fs_principal_members.visible_from_seq,
                 'untilSeq', fs_principal_members.visible_until_seq
               )),
               true
             )
             ELSE COALESCE(fs_principal_members.metadata, '{}'::jsonb) || COALESCE(EXCLUDED.metadata, '{}'::jsonb)
           END,
           visible_from_seq = CASE
             WHEN fs_principal_members.valid_to IS NOT NULL THEN EXCLUDED.visible_from_seq
             ELSE GREATEST(fs_principal_members.visible_from_seq, EXCLUDED.visible_from_seq)
           END,
           visible_until_seq = NULL,
           valid_from = CASE
             WHEN fs_principal_members.valid_to IS NOT NULL THEN now()
             ELSE fs_principal_members.valid_from
           END,
           valid_to = NULL,
           updated_at = now()`,
        [
          rec.principalType,
          rec.principalId,
          rec.userId,
          rec.visibleFromSeq ?? 0,
          JSON.stringify(rec.metadata ?? {}),
        ]
      );
    } else if (rec.principalType === 'conversation' && rec.visibleUntilSeq != null) {
      await db.query(
        `INSERT INTO fs_principal_members
           (principal_type, principal_id, user_id, visible_from_seq, visible_until_seq, valid_from, valid_to, metadata, updated_at)
         VALUES ($1, $2, $3::uuid, $4, $5, now(), now(), $6::jsonb, now())
         ON CONFLICT (principal_type, principal_id, user_id)
         DO UPDATE SET
           visible_until_seq = CASE
             WHEN fs_principal_members.valid_to IS NULL THEN EXCLUDED.visible_until_seq
             ELSE COALESCE(fs_principal_members.visible_until_seq, EXCLUDED.visible_until_seq)
           END,
           valid_to = COALESCE(fs_principal_members.valid_to, now()),
           updated_at = now()`,
        [
          rec.principalType,
          rec.principalId,
          rec.userId,
          rec.visibleFromSeq ?? 0,
          rec.visibleUntilSeq,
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
