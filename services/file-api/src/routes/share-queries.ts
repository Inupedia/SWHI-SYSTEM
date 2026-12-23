import type {
  FileAccessTier,
  FileAclAction,
  FileGrantSourceType,
  FileGrantSubjectType,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { formatDisplayName, userDisplayNameSubquerySql } from './files/shared.js';
import { grantTargetDisplaySql } from './files/shared-view.js';

export interface DirectoryUser {
  id: string;
  login: string;
  displayName: string;
}

export interface GrantRow {
  id: string;
  resource_id: string;
  version_id: string | null;
  version_number: number | null;
  subject_type: FileGrantSubjectType;
  subject_id: string;
  subject_login: string | null;
  subject_display_label: string | null;
  actions: FileAclAction[];
  access_tier: FileAccessTier;
  watermark: boolean;
  source_type: FileGrantSourceType;
  source_id: string;
  source_seq: string | null;
  project_id: string | null;
  granted_by_user_id: string;
  granted_by_login: string;
  granted_by_display_name: string | null;
  granted_at: Date;
  expires_at: Date | null;
  revoked_at: Date | null;
  metadata: Record<string, unknown>;
}

export async function queryShareDirectoryAndGrants(params: {
  pool: Pool;
  resourceId: string;
  actorUserId: string;
  searchQuery: string;
  canManageAllGrants: boolean;
}) {
  const { pool, resourceId, actorUserId, searchQuery, canManageAllGrants } = params;
  const [recipients, depts, projects, grants] = await Promise.all([
    pool.query<DirectoryUser>(
      `SELECT u.platform_user_id AS id, u.user_login AS login,
              COALESCE(u.display_name, s.user_display_name, u.user_login) AS "displayName"
       FROM fs_platform_users u
       LEFT JOIN LATERAL (
         SELECT user_display_name FROM fs_business_sessions
         WHERE user_id::text = u.platform_user_id AND user_login = u.user_login
         ORDER BY created_at DESC LIMIT 1
       ) s ON true
       WHERE u.platform_user_id <> $1
         AND (
           strpos(lower(u.user_login), lower($2)) > 0
           OR strpos(lower(COALESCE(u.display_name, s.user_display_name, '')), lower($2)) > 0
           OR $2 = ''
         )
       ORDER BY u.user_login, u.platform_user_id LIMIT 50`,
      [actorUserId, searchQuery]
    ),
    pool.query<{ dept_id: string; name: string }>(
      `SELECT dept_id, name FROM fs_departments
       WHERE $1 = '' OR strpos(lower(name), lower($1)) > 0 OR strpos(lower(dept_id), lower($1)) > 0
       ORDER BY name ASC LIMIT 30`,
      [searchQuery]
    ),
    pool.query<{ project_id: string; project_name: string }>(
      `SELECT project_id, project_name FROM fs_project_spaces
       WHERE status = 'active'
         AND ($1 = '' OR strpos(lower(project_name), lower($1)) > 0 OR strpos(lower(project_id), lower($1)) > 0)
       ORDER BY updated_at DESC LIMIT 20`,
      [searchQuery]
    ),
    pool.query<GrantRow>(
      `SELECT g.*,
              v.version AS version_number,
              COALESCE(u.user_login, g.metadata->>'sharedWithLogin', g.subject_id) AS subject_login,
              ${grantTargetDisplaySql('g', '$2')} AS subject_display_label,
              ${userDisplayNameSubquerySql('g.granted_by_user_id', 'g.granted_by_login')} AS granted_by_display_name
       FROM fs_grants g
       LEFT JOIN fs_file_versions v ON v.id = g.version_id
       LEFT JOIN fs_platform_users u ON g.subject_type = 'user' AND u.platform_user_id = g.subject_id
       WHERE g.resource_id = $1
         AND g.revoked_at IS NULL
       ORDER BY g.granted_at DESC`,
      [resourceId, actorUserId]
    ),
  ]);

  const principals = [
    ...depts.rows.map((d) => ({
      subjectType: 'dept' as const,
      subjectId: d.dept_id,
      label: `部门 · ${d.name}`,
    })),
    ...projects.rows.flatMap((p) => [
      {
        subjectType: 'project_role' as const,
        subjectId: `${p.project_id}#member`,
        label: `项目全员 · ${p.project_name}`,
      },
      {
        subjectType: 'project_role' as const,
        subjectId: `${p.project_id}#discipline:水工`,
        label: `水工专业 · ${p.project_name}`,
      },
      {
        subjectType: 'project_role' as const,
        subjectId: `${p.project_id}#discipline:施工`,
        label: `施工专业 · ${p.project_name}`,
      },
      {
        subjectType: 'project_role' as const,
        subjectId: `${p.project_id}#discipline:机电`,
        label: `机电专业 · ${p.project_name}`,
      },
    ]),
  ];

  const visibleGrants = grants.rows.filter(
    (g) => canManageAllGrants || g.granted_by_user_id === actorUserId || g.source_type === 'share'
  );

  const nowMs = Date.now();
  return {
    recipients: recipients.rows,
    principals,
    grants: visibleGrants.map((row) => {
      const isExpired = Boolean(row.expires_at && row.expires_at.getTime() <= nowMs);
      const displayTarget =
        row.subject_type === 'user'
          ? formatDisplayName(row.subject_display_label, row.subject_login ?? row.subject_id)
          : row.subject_display_label || `${row.subject_type}:${row.subject_id}`;
      const sharedByDisplay = formatDisplayName(row.granted_by_display_name, row.granted_by_login);
      return {
        id: row.id,
        login: displayTarget,
        sharedBy: row.granted_by_login,
        sharedByDisplayName: sharedByDisplay,
        createdAt: row.granted_at.toISOString(),
        active: !isExpired && row.revoked_at === null,
        subjectType: row.subject_type,
        subjectId: row.subject_id,
        sourceType: row.source_type,
        sourceId: row.source_id,
        versionId: row.version_id,
        accessTier: row.access_tier,
        watermark: row.watermark,
        expiresAt: row.expires_at ? row.expires_at.toISOString() : null,
        canRevoke: canManageAllGrants || row.granted_by_user_id === actorUserId,
      };
    }),
    allGrants: visibleGrants.map((row) => {
      const isExpired = Boolean(row.expires_at && row.expires_at.getTime() <= nowMs);
      const subjectLabel =
        row.subject_type === 'user'
          ? formatDisplayName(row.subject_display_label, row.subject_login ?? row.subject_id)
          : row.subject_display_label || `${row.subject_type}:${row.subject_id}`;
      return {
        id: row.id,
        resourceId: row.resource_id,
        versionId: row.version_id,
        versionNumber: row.version_number,
        subjectType: row.subject_type,
        subjectId: row.subject_id,
        subjectLabel,
        actions: row.actions,
        accessTier: row.access_tier,
        watermark: row.watermark,
        sourceType: row.source_type,
        sourceId: row.source_id,
        sourceSeq: row.source_seq != null ? Number(row.source_seq) : null,
        projectId: row.project_id,
        grantedByUserId: row.granted_by_user_id,
        grantedByLogin: row.granted_by_login,
        grantedByDisplayName: formatDisplayName(row.granted_by_display_name, row.granted_by_login),
        grantedAt: row.granted_at.toISOString(),
        expiresAt: row.expires_at ? row.expires_at.toISOString() : null,
        revokedAt: row.revoked_at ? row.revoked_at.toISOString() : null,
        active: !isExpired && row.revoked_at === null,
      };
    }),
  };
}
