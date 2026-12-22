import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { syncDepartmentsHierarchy, syncPrincipalMemberships } from '../auth/principals.js';
import { ACL_ROLE_PRESETS, type FileActor } from '../auth/scope.js';
import { sanitizeNodeName } from './mime.js';
import { lockFileLocation } from './tree.js';

export interface EnsureDepartmentSpaceInput {
  deptId: string;
  name: string;
  parentId?: string | null;
  leaderUserIds?: readonly string[];
  memberUserIds?: readonly string[];
  actor: FileActor;
}

export interface DepartmentFileSpaceSummary {
  deptId: string;
  name: string;
  parentId: string | null;
  locationId: string;
  rootNodeId: string;
}

/**
 * Provisions an isolated department workspace folder inside `space.department` (`acl_inherit = false`
 * so sibling departments cannot browse each other), wiring ReBAC rules:
 * - `dept:{deptId}` -> read/write (`editor` + `submit`)
 * - `dept_lead:{deptId}` -> full `lead`
 * - Ancestor `dept_lead`s automatically inherit read-only access via `led_depts` in `authorize()`.
 */
export async function ensureDepartmentFileSpace(
  db: PoolClient,
  input: EnsureDepartmentSpaceInput
): Promise<DepartmentFileSpaceSummary> {
  const deptId = input.deptId.trim();
  const cleanLabel = sanitizeNodeName(input.name.trim().replace(/[/\\:*?"<>|]+/g, ' ').trim());
  const folderName = cleanLabel || `部门-${deptId.slice(0, 8)}`;

  const locRes = await db.query<{ id: string }>(
    `SELECT id
     FROM fs_locations
     WHERE category = 'department' AND adapter_kind = 'managed_posix' AND read_only = false AND enabled = true
     ORDER BY (id = 'space.department') DESC, sort_order ASC
     LIMIT 1`
  );
  const locationId = locRes.rows[0]?.id;
  if (!locationId) {
    throw new Error('Managed department storage location (space.department) is unavailable');
  }

  await lockFileLocation(db, locationId);

  await syncDepartmentsHierarchy(db, [
    {
      deptId,
      name: input.name.trim(),
      parentId: input.parentId ?? null,
      ...(input.leaderUserIds ? { leaderUserIds: [...input.leaderUserIds] } : {}),
    },
  ]);

  if (input.memberUserIds && input.memberUserIds.length > 0) {
    await syncPrincipalMemberships(
      db,
      input.memberUserIds.map((userId) => ({
        principalType: 'dept' as const,
        principalId: deptId,
        userId,
        visibleFromSeq: 0,
        active: true,
      }))
    );
  }

  const existingDept = await db.query<{ root_node_id: string | null }>(
    `SELECT root_node_id FROM fs_departments WHERE dept_id = $1 FOR UPDATE`,
    [deptId]
  );

  let rootNodeId = existingDept.rows[0]?.root_node_id ?? null;
  if (rootNodeId) {
    const nodeRes = await db.query<{ id: string; status: string }>(
      `SELECT id, status FROM fs_nodes WHERE id = $1`,
      [rootNodeId]
    );
    if (!nodeRes.rows[0] || nodeRes.rows[0].status !== 'active') {
      rootNodeId = null;
    }
  }

  if (!rootNodeId) {
    const existingFolder = await db.query<{ id: string }>(
      `SELECT id FROM fs_nodes
       WHERE location_id = $1 AND parent_id IS NULL AND name = $2 AND kind = 'folder' AND status = 'active'
       LIMIT 1`,
      [locationId, folderName]
    );
    if (existingFolder.rows[0]) {
      rootNodeId = existingFolder.rows[0].id;
    } else {
      rootNodeId = randomUUID();
      await db.query(
        `INSERT INTO fs_nodes (
           id, location_id, parent_id, kind, name, virtual_path,
           mime_type, extension, size_bytes, owner_login, owner_user_id, status, acl_inherit
         ) VALUES ($1, $2, NULL, 'folder', $3, $4, 'inode/directory', '', 0, $5, $6::uuid, 'active', false)`,
        [
          rootNodeId,
          locationId,
          folderName,
          `/${folderName}`,
          input.actor.login || `user-${input.actor.id.slice(0, 8)}`,
          input.actor.id,
        ]
      );
    }
  }

  await db.query(`UPDATE fs_nodes SET acl_inherit = false WHERE id = $1`, [rootNodeId]);

  await db.query(
    `INSERT INTO fs_node_acls (node_id, principal_type, principal_id, effect, actions, inherit, created_by_user_id)
     VALUES ($1, 'dept', $2, 'allow', $3::text[], true, $4::uuid)
     ON CONFLICT (node_id, principal_type, principal_id, effect)
     DO UPDATE SET actions = EXCLUDED.actions, inherit = true, updated_at = now()`,
    [rootNodeId, deptId, [...ACL_ROLE_PRESETS.submitter, 'delete'], input.actor.id]
  );

  await db.query(
    `INSERT INTO fs_node_acls (node_id, principal_type, principal_id, effect, actions, inherit, created_by_user_id)
     VALUES ($1, 'dept_lead', $2, 'allow', $3::text[], true, $4::uuid)
     ON CONFLICT (node_id, principal_type, principal_id, effect)
     DO UPDATE SET actions = EXCLUDED.actions, inherit = true, updated_at = now()`,
    [rootNodeId, deptId, [...ACL_ROLE_PRESETS.lead], input.actor.id]
  );

  await db.query(
    `UPDATE fs_departments SET location_id = $2, root_node_id = $3::uuid, updated_at = now() WHERE dept_id = $1`,
    [deptId, locationId, rootNodeId]
  );

  return {
    deptId,
    name: input.name.trim(),
    parentId: input.parentId ?? null,
    locationId,
    rootNodeId,
  };
}
