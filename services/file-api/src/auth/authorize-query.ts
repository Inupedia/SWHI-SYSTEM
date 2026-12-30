import type {
  FileAccessTier,
  FileAclAction,
  FileGrantSourceType,
  FileGrantSubjectType,
  FileSensitivityLevel,
} from '@swhi/system-contracts';
import {
  activeGrantSubjectMatchSql,
  ledDepartmentSubtreeCteSql,
  nodeAclMatchSql,
} from './principals.js';
import {
  datahubMenuPermissionLevel,
  membershipActorMatchSql,
  type FileActor,
  type FileQueries,
  type LocationPermission,
  type ScopedFileNode,
} from './scope.js';

export interface MatchedGrantSummary {
  id: string;
  versionId: string | null;
  subjectType: FileGrantSubjectType;
  subjectId: string;
  actions: FileAclAction[];
  accessTier: FileAccessTier;
  watermark: boolean;
  sourceType: FileGrantSourceType;
  sourceId: string;
  sourceSeq: number | null;
  projectId: string | null;
  grantedByLogin: string;
  grantedByDisplayName?: string | null;
  subjectLabel?: string | null;
}

export type LoadedAuthorizeNode = ScopedFileNode & {
  membership: LocationPermission | null;
  directly_shared?: boolean;
  matched_grants?: MatchedGrantSummary[] | null;
  owning_project_id?: string | null;
  owning_project_status?: string | null;
  owning_dept_id?: string | null;
  dept_lead_subtree_read?: boolean;
  db_actor_clearance?: FileSensitivityLevel | null;
  db_actor_display_name?: string | null;
  db_actor_employee_no?: string | null;
};

export async function loadAuthorizeNodeRow(
  db: FileQueries,
  resourceId: string,
  actor: FileActor,
  actorRoles: readonly string[]
): Promise<LoadedAuthorizeNode | undefined> {
  const datahubMenuPerm = datahubMenuPermissionLevel(actor);
  const {
    rows: [node],
  } = await db.query<LoadedAuthorizeNode>(
    `WITH RECURSIVE anc AS (
       SELECT id, parent_id, acl_inherit, 0 AS depth
       FROM fs_nodes
       WHERE id = $1
       UNION ALL
       SELECT p.id, p.parent_id, p.acl_inherit, anc.depth + 1
       FROM fs_nodes p
       JOIN anc ON p.id = anc.parent_id
     ),
     ${ledDepartmentSubtreeCteSql('led_depts', '$2')}
     SELECT n.*, l.category AS location_category, l.read_only AS location_read_only,
            l.adapter_kind AS location_adapter_kind,
            CASE
              WHEN l.category NOT IN ('personal', 'chat') AND 'platform_admin' = ANY($4::text[])
                THEN CASE WHEN l.read_only THEN 'read' ELSE 'admin' END
              WHEN m.permission IS NOT NULL THEN m.permission
              WHEN l.category = 'datahub' AND $5::text = 'admin'
                THEN CASE WHEN l.read_only THEN 'read' ELSE 'admin' END
              WHEN l.category = 'datahub' AND (
                $5::text = 'write'
                OR ($5::text IS NULL AND EXISTS (
                  SELECT 1 FROM fs_principal_members pm
                  WHERE pm.user_id = $2::uuid AND pm.principal_type = 'org_role' AND pm.principal_id = 'datahub_member' AND pm.valid_to IS NULL
                ))
              ) THEN CASE WHEN l.read_only THEN 'read' ELSE 'write' END
              WHEN l.category = 'datahub' AND (
                $5::text = 'read'
                OR ($5::text = 'read_only_cap' AND EXISTS (
                  SELECT 1 FROM fs_principal_members pm
                  WHERE pm.user_id = $2::uuid AND pm.principal_type = 'org_role' AND pm.principal_id = 'datahub_member' AND pm.valid_to IS NULL
                ))
              ) THEN 'read'
              ELSE NULL
            END AS membership,
            CASE WHEN n.parent_id IS NULL THEN false ELSE fs_hidden_by_parent(n.parent_id) END AS hidden_by_parent,
            (SELECT v.id FROM fs_file_versions v WHERE v.node_id = n.id ORDER BY (v.version = n.version) DESC, v.version DESC LIMIT 1) AS current_version_id,
            (SELECT ps.project_id FROM fs_project_spaces ps JOIN anc ON anc.id = ps.root_node_id LIMIT 1) AS owning_project_id,
            (SELECT ps.status FROM fs_project_spaces ps JOIN anc ON anc.id = ps.root_node_id LIMIT 1) AS owning_project_status,
            (SELECT fd.dept_id FROM fs_departments fd JOIN anc ON anc.id = fd.root_node_id LIMIT 1) AS owning_dept_id,
            EXISTS (
              SELECT 1 FROM fs_departments fd
              JOIN anc ON anc.id = fd.root_node_id
              WHERE fd.dept_id IN (SELECT dept_id FROM led_depts)
            ) AS dept_lead_subtree_read,
            (SELECT u.clearance_level FROM fs_platform_users u WHERE u.platform_user_id = $2::text LIMIT 1) AS db_actor_clearance,
            (SELECT u.display_name FROM fs_platform_users u WHERE u.platform_user_id = $2::text LIMIT 1) AS db_actor_display_name,
            (SELECT u.employee_no FROM fs_platform_users u WHERE u.platform_user_id = $2::text LIMIT 1) AS db_actor_employee_no,
            COALESCE(
              (SELECT jsonb_agg(jsonb_build_object('id', anc.id, 'depth', anc.depth, 'aclInherit', anc.acl_inherit) ORDER BY anc.depth DESC)
               FROM anc),
              '[]'::jsonb
            ) AS acl_chain,
            COALESCE(
              (SELECT jsonb_agg(jsonb_build_object(
                 'nodeId', a.node_id,
                 'principalType', a.principal_type,
                 'principalId', a.principal_id,
                 'effect', a.effect,
                 'actions', a.actions,
                 'inherit', a.inherit
               ))
               FROM fs_node_acls a
               JOIN anc ON anc.id = a.node_id
               WHERE ${nodeAclMatchSql({
                 alias: 'a',
                 userIdParam: '$2',
                 loginParam: '$3',
                 rolesParam: '$4',
               })}),
              '[]'::jsonb
            ) AS acl_rules,
            COALESCE(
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
                 'grantedByLogin', g.granted_by_login,
                 'grantedByDisplayName', COALESCE(
                   (SELECT NULLIF(btrim(u.display_name), '') FROM fs_platform_users u WHERE u.platform_user_id = g.granted_by_user_id::text LIMIT 1),
                   (SELECT NULLIF(btrim(s.user_display_name), '') FROM fs_business_sessions s WHERE s.user_id = g.granted_by_user_id ORDER BY s.created_at DESC LIMIT 1),
                   g.granted_by_login
                 ),
                 'subjectLabel', COALESCE(NULLIF(btrim(g.metadata->>'conversationTitle'), ''), g.metadata->>'sharedWithLogin')
               ) ORDER BY g.granted_at DESC)
               FROM fs_grants g
               WHERE g.resource_id = n.id
                 AND ${activeGrantSubjectMatchSql({
                   alias: 'g',
                   userIdParam: '$2',
                   loginParam: '$3',
                   rolesParam: '$4',
                   ledDeptsCte: 'led_depts',
                 })}),
              '[]'::jsonb
            ) AS matched_grants
     FROM fs_nodes n
     JOIN fs_locations l ON l.id = n.location_id AND l.enabled
     LEFT JOIN LATERAL (
       SELECT m.permission
       FROM fs_space_memberships m
       WHERE m.location_id = l.id
         AND m.active
         AND ${membershipActorMatchSql('m', '$2', '$3')}
       ORDER BY (m.user_id IS NOT NULL) DESC,
                CASE m.permission WHEN 'admin' THEN 3 WHEN 'write' THEN 2 ELSE 1 END DESC
       LIMIT 1
     ) m ON true
     WHERE n.id = $1`,
    [resourceId, actor.id, actor.login, actorRoles, datahubMenuPerm]
  );
  return node;
}
