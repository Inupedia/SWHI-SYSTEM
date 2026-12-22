import { randomUUID } from 'node:crypto';
import type {
  ProjectFileCategory,
  ProjectFileSpace,
  ProjectFileSpaceStatus,
} from '@swhi/system-contracts';
import type { PoolClient } from 'pg';
import {
  checkNodeAccess,
  type FileActor,
  type FileQueries,
} from '../auth/scope.js';
import { sanitizeNodeName } from './mime.js';
import {
  applyProjectSpaceRebacAcls,
  type ProjectMemberRoleAssignment,
} from './project-space-acls.js';
import { lockFileLocation } from './tree.js';

export type { ProjectMemberRoleAssignment };

export interface ProjectSpaceRow {
  project_id: string;
  project_code: string | null;
  project_name: string;
  location_id: string;
  root_node_id: string;
  category_nodes: Record<string, string>;
  status: ProjectFileSpaceStatus;
  created_by_user_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface EnsureProjectFileSpaceInput {
  projectId: string;
  projectName: string;
  projectCode?: string | null;
  status?: ProjectFileSpaceStatus;
  actor: FileActor;
  memberUserIds?: readonly string[];
  memberRoles?: readonly ProjectMemberRoleAssignment[];
  isolateMembers?: boolean;
  category?: ProjectFileCategory;
}

interface FolderTemplateNode {
  name: string;
  category?: ProjectFileCategory;
  discipline?: string;
  children?: readonly FolderTemplateNode[];
}

/**
 * Standard hydraulic engineering project directory skeleton (extensible; users/workflows
 * may freely add custom discipline subdirectories inside any folder).
 */
export const HYDRAULIC_PROJECT_SPACE_TEMPLATE: readonly FolderTemplateNode[] = [
  {
    name: '01 项目管理',
    children: [
      { name: '项目批复', category: 'approval' },
      { name: '委托合同', category: 'contract' },
      { name: '项目策划', category: 'planning' },
    ],
  },
  {
    name: '02 基础资料',
    category: 'basic_data',
    children: [
      { name: '水文', discipline: '水文' },
      { name: '地质', discipline: '地质' },
      { name: '测绘', discipline: '测绘' },
    ],
  },
  {
    name: '03 专业设计',
    category: 'design',
    children: [
      { name: '水工', discipline: '水工' },
      { name: '施工', discipline: '施工' },
      { name: '机电', discipline: '机电' },
    ],
  },
  { name: '04 专业提资', category: 'submission' },
  { name: '05 校审成果', category: 'review' },
  { name: '06 正式交付', category: 'delivery' },
  { name: '07 归档资料', category: 'archive' },
] as const;

function buildProjectRootFolderName(projectName: string, projectCode?: string | null): string {
  const cleanCode = projectCode?.trim() || '';
  const rawLabel = cleanCode && !projectName.includes(cleanCode)
    ? `${cleanCode} ${projectName.trim()}`
    : projectName.trim();
  const sanitized = sanitizeNodeName(rawLabel.replace(/[/\\:*?"<>|]+/g, ' ').trim());
  return sanitized || sanitizeNodeName(`项目-${randomUUID().slice(0, 8)}`) || '工程项目';
}

async function ensureFolderNode(
  db: PoolClient,
  params: {
    locationId: string;
    parentId: string | null;
    parentPath: string;
    name: string;
    actor: FileActor;
  }
): Promise<{ id: string; virtualPath: string }> {
  const existing = await db.query<{ id: string; virtual_path: string }>(
    `SELECT id, virtual_path
     FROM fs_nodes
     WHERE location_id = $1
       AND parent_id IS NOT DISTINCT FROM $2::uuid
       AND name = $3
       AND kind = 'folder'
       AND status = 'active'
     LIMIT 1`,
    [params.locationId, params.parentId, params.name]
  );
  if (existing.rows[0]) {
    return { id: existing.rows[0].id, virtualPath: existing.rows[0].virtual_path };
  }

  const id = randomUUID();
  const virtualPath = params.parentPath ? `${params.parentPath}/${params.name}` : `/${params.name}`;
  await db.query(
    `INSERT INTO fs_nodes (
       id, location_id, parent_id, kind, name, virtual_path,
       mime_type, extension, size_bytes, owner_login, owner_user_id, status
     ) VALUES ($1, $2, $3, 'folder', $4, $5, 'inode/directory', '', 0, $6, $7, 'active')`,
    [
      id,
      params.locationId,
      params.parentId,
      params.name,
      virtualPath,
      params.actor.login || `user-${params.actor.id.slice(0, 8)}`,
      params.actor.id,
    ]
  );
  return { id, virtualPath };
}

async function ensureSpaceMembershipForActor(
  db: PoolClient,
  locationId: string,
  actor: { id: string; login: string },
  minPermission: 'read' | 'write' = 'write'
): Promise<void> {
  const safeLogin = (actor.login || `user-${actor.id.slice(0, 8)}`).trim();
  const existingByUuid = await db.query<{ user_login: string; permission: string; active: boolean }>(
    `SELECT user_login, permission, active
     FROM fs_space_memberships
     WHERE location_id = $1 AND user_id = $2::uuid
     LIMIT 1`,
    [locationId, actor.id]
  );
  if (existingByUuid.rows[0]) {
    const cur = existingByUuid.rows[0];
    const shouldUpgrade = minPermission === 'write' && cur.permission === 'read';
    if (!cur.active || shouldUpgrade) {
      await db.query(
        `UPDATE fs_space_memberships
         SET active = true,
             permission = CASE WHEN $3 AND permission = 'read' THEN 'write' ELSE permission END
         WHERE location_id = $1 AND user_login = $2`,
        [locationId, cur.user_login, shouldUpgrade]
      );
    }
    return;
  }

  await db.query(
    `INSERT INTO fs_space_memberships (location_id, user_login, user_id, permission, active)
     VALUES ($1, $2, $3::uuid, $4, true)
     ON CONFLICT (location_id, user_login)
     DO UPDATE SET
       user_id = COALESCE(fs_space_memberships.user_id, EXCLUDED.user_id),
       active = true,
       permission = CASE
         WHEN fs_space_memberships.permission = 'admin' THEN 'admin'
         WHEN EXCLUDED.permission = 'write' THEN 'write'
         ELSE fs_space_memberships.permission
       END`,
    [locationId, safeLogin, actor.id, minPermission]
  );
}

function mapProjectSpaceRow(
  row: ProjectSpaceRow,
  category?: ProjectFileCategory
): ProjectFileSpace {
  const categoryNodes = row.category_nodes ?? {};
  const targetNodeId = category ? categoryNodes[category] ?? row.root_node_id : row.root_node_id;
  return {
    projectId: row.project_id,
    projectCode: row.project_code,
    projectName: row.project_name,
    locationId: row.location_id,
    rootNodeId: row.root_node_id,
    targetNodeId,
    categoryNodes,
    status: row.status,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function ensureProjectFileSpace(
  db: PoolClient,
  input: EnsureProjectFileSpaceInput
): Promise<ProjectFileSpace> {
  const projectId = input.projectId.trim();
  const projectName = input.projectName.trim();
  const projectCode = input.projectCode?.trim() || null;
  const nextStatus: ProjectFileSpaceStatus = input.status ?? 'active';

  const locRes = await db.query<{ id: string }>(
    `SELECT id
     FROM fs_locations
     WHERE category = 'project' AND adapter_kind = 'managed_posix' AND read_only = false AND enabled = true
     ORDER BY (id = 'space.project') DESC, sort_order ASC
     LIMIT 1`
  );
  const rawLocationId = locRes.rows[0]?.id;
  if (!rawLocationId) {
    throw new Error('Managed project storage location (space.project) is unavailable');
  }
  const locationId: string = rawLocationId;

  await lockFileLocation(db, locationId);
  await ensureSpaceMembershipForActor(db, locationId, input.actor, 'write');

  // Check if a mapping already exists for this projectId
  const existingSpaceRes = await db.query<ProjectSpaceRow>(
    `SELECT * FROM fs_project_spaces WHERE project_id = $1 FOR UPDATE`,
    [projectId]
  );
  let rootNodeId: string;
  let rootVirtualPath: string;

  const existingSpace = existingSpaceRes.rows[0];
  if (existingSpace) {
    const rootCheck = await db.query<{ id: string; virtual_path: string; status: string }>(
      `SELECT id, virtual_path, status FROM fs_nodes WHERE id = $1`,
      [existingSpace.root_node_id]
    );
    if (rootCheck.rows[0] && rootCheck.rows[0].status === 'active') {
      rootNodeId = rootCheck.rows[0].id;
      rootVirtualPath = rootCheck.rows[0].virtual_path;
    } else {
      const folderName = buildProjectRootFolderName(projectName, projectCode);
      const createdRoot = await ensureFolderNode(db, {
        locationId,
        parentId: null,
        parentPath: '',
        name: folderName,
        actor: input.actor,
      });
      rootNodeId = createdRoot.id;
      rootVirtualPath = createdRoot.virtualPath;
    }
  } else {
    let folderName = buildProjectRootFolderName(projectName, projectCode);
    // Avoid colliding with a different projectId's root folder
    const collision = await db.query<{ id: string }>(
      `SELECT n.id
       FROM fs_nodes n
       JOIN fs_project_spaces ps ON ps.root_node_id = n.id
       WHERE n.location_id = $1 AND n.parent_id IS NULL AND n.name = $2 AND ps.project_id <> $3
       LIMIT 1`,
      [locationId, folderName, projectId]
    );
    if (collision.rowCount) {
      folderName = sanitizeNodeName(`${folderName} (${projectId.slice(-6)})`) || folderName;
    }
    const createdRoot = await ensureFolderNode(db, {
      locationId,
      parentId: null,
      parentPath: '',
      name: folderName,
      actor: input.actor,
    });
    rootNodeId = createdRoot.id;
    rootVirtualPath = createdRoot.virtualPath;
  }

  // Ensure standard template directories exist
  const categoryNodes: Record<string, string> = {
    ...(existingSpace?.category_nodes ?? {}),
  };

  const disciplineNodes: Record<string, string> = {};

  async function walkTemplate(
    nodes: readonly FolderTemplateNode[],
    parentId: string,
    parentPath: string
  ): Promise<void> {
    for (const item of nodes) {
      const folder = await ensureFolderNode(db, {
        locationId,
        parentId,
        parentPath,
        name: item.name,
        actor: input.actor,
      });
      if (item.category) {
        categoryNodes[item.category] = folder.id;
      }
      if (item.discipline) {
        disciplineNodes[item.discipline] = folder.id;
      }
      if (item.children && item.children.length > 0) {
        await walkTemplate(item.children, folder.id, folder.virtualPath);
      }
    }
  }

  await walkTemplate(HYDRAULIC_PROJECT_SPACE_TEMPLATE, rootNodeId, rootVirtualPath);
  await applyProjectSpaceRebacAcls(db, {
    projectId,
    rootNodeId,
    status: nextStatus,
    actor: input.actor,
    memberUserIds: input.memberUserIds,
    memberRoles: input.memberRoles,
    isolateMembers: input.isolateMembers,
    categoryNodes,
    disciplineNodes,
  });

  const upserted = await db.query<ProjectSpaceRow>(
    `INSERT INTO fs_project_spaces (
       project_id, project_code, project_name, location_id, root_node_id,
       category_nodes, status, created_by_user_id, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8::uuid, now())
     ON CONFLICT (project_id)
     DO UPDATE SET
       project_code = COALESCE(EXCLUDED.project_code, fs_project_spaces.project_code),
       project_name = EXCLUDED.project_name,
       location_id = EXCLUDED.location_id,
       root_node_id = EXCLUDED.root_node_id,
       category_nodes = EXCLUDED.category_nodes,
       status = EXCLUDED.status,
       updated_at = now()
     RETURNING *`,
    [
      projectId,
      projectCode,
      projectName,
      locationId,
      rootNodeId,
      JSON.stringify(categoryNodes),
      nextStatus,
      input.actor.id,
    ]
  );

  return mapProjectSpaceRow(upserted.rows[0]!, input.category);
}

export async function getProjectFileSpace(
  db: FileQueries,
  actor: FileActor,
  projectId: string,
  category?: ProjectFileCategory
): Promise<
  | { status: 'ok'; space: ProjectFileSpace }
  | { status: 'not_found' }
  | { status: 'forbidden' }
> {
  const {
    rows: [row],
  } = await db.query<ProjectSpaceRow>(
    `SELECT * FROM fs_project_spaces WHERE project_id = $1`,
    [projectId.trim()]
  );
  if (!row) return { status: 'not_found' };

  const access = await checkNodeAccess(db, actor, row.root_node_id, 'read', { allowTrash: false });
  if (!access.allowed) {
    return access.reason === 'FORBIDDEN' ? { status: 'forbidden' } : { status: 'not_found' };
  }
  return { status: 'ok', space: mapProjectSpaceRow(row, category) };
}
