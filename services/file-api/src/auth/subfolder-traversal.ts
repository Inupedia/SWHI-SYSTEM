import {
  baselineActionsForPermission,
  computeEffectiveAclActions,
  type LocationPermission,
} from './acl-evaluator.js';
import { nodeAclMatchSql } from './principals.js';
import type { FileActor, FileQueries, ScopedFileNode } from './scope.js';

export function clearanceBoundSql(nodeAlias: string, userIdParam: string): string {
  return `(CASE ${nodeAlias}.sensitivity_level WHEN 'controlled' THEN 2 WHEN 'internal' THEN 1 ELSE 0 END)
    <= (CASE COALESCE((SELECT u.clearance_level FROM fs_platform_users u WHERE u.platform_user_id = ${userIdParam}::text LIMIT 1), 'controlled')
          WHEN 'controlled' THEN 2 WHEN 'internal' THEN 1 ELSE 0 END)`;
}

/**
 * Asserts that `nodeAlias` and its unbroken `acl_inherit = true` ancestor chain carry NO
 * matching `deny` ACL rule (either direct `depth = 0` or inherited `d_acl.inherit = true`).
 */
export function hasNoInheritedDenySql(params: {
  nodeAlias: string;
  action: 'browse' | 'delete';
  userIdParam: string;
  loginParam: string;
  rolesParam: string;
}): string {
  const { nodeAlias: n, action, userIdParam, loginParam, rolesParam } = params;
  const matchDeny = nodeAclMatchSql({
    alias: 'd_acl',
    userIdParam,
    loginParam,
    rolesParam,
  });
  return `NOT EXISTS (
    WITH RECURSIVE deny_chain AS (
      SELECT ${n}.id AS id, ${n}.parent_id AS parent_id, ${n}.acl_inherit AS child_inherits, 0 AS depth
      UNION ALL
      SELECT p.id, p.parent_id, p.acl_inherit, dc.depth + 1
      FROM fs_nodes p
      JOIN deny_chain dc ON p.id = dc.parent_id
      WHERE dc.child_inherits = true
    )
    SELECT 1
    FROM deny_chain dc
    JOIN fs_node_acls d_acl ON d_acl.node_id = dc.id
    WHERE d_acl.effect = 'deny'
      AND '${action}' = ANY(d_acl.actions)
      AND (dc.depth = 0 OR d_acl.inherit = true)
      AND ${matchDeny}
  )`;
}

/**
 * Evaluates whether a VFS space (`locationAlias`) contains at least one active, non-hidden,
 * clearance-permitted node with an `allow` `'browse'` ACL that is NOT overridden by an explicit
 * or inherited `deny` `'browse'` rule.
 */
export function spaceHasSubtreeBrowseAclSql(params: {
  locationAlias: string;
  userIdParam: string;
  loginParam: string;
  rolesParam: string;
}): string {
  const { locationAlias: l, userIdParam, loginParam, rolesParam } = params;
  const matchAllow = nodeAclMatchSql({
    alias: 'a_acl',
    userIdParam,
    loginParam,
    rolesParam,
  });
  return `EXISTS (
    SELECT 1
    FROM fs_node_acls a_acl
    JOIN fs_nodes fn ON fn.id = a_acl.node_id
    WHERE fn.location_id = ${l}.id
      AND fn.status = 'active'
      AND NOT fs_hidden_by_parent(fn.parent_id)
      AND ${clearanceBoundSql('fn', userIdParam)}
      AND a_acl.effect = 'allow'
      AND 'browse' = ANY(a_acl.actions)
      AND ${matchAllow}
      AND ${hasNoInheritedDenySql({
        nodeAlias: 'fn',
        action: 'browse',
        userIdParam,
        loginParam,
        rolesParam,
      })}
  )`;
}

/**
 * Evaluates whether an already-loaded `parentId` folder genuinely grants **inheritable** container
 * `browse` down to `acl_inherit = true` children (excluding non-inheriting `fs_grants` shares on
 * `parentId` and excluding `inherit = false` ACL rules on `parentId`).
 */
export function doesFolderGrantInheritedBrowse(
  folder: ScopedFileNode,
  spacePermission: LocationPermission
): boolean {
  if (folder.location_category === 'personal') return true;
  if (spacePermission === 'admin') return true;
  const parentChain = Array.isArray(folder.acl_chain)
    ? folder.acl_chain.map((a) => ({ ...a, depth: a.depth + 1 }))
    : [{ id: folder.id, depth: 1, aclInherit: Boolean(folder.acl_inherit ?? true) }];
  const syntheticChain = [
    ...parentChain,
    { id: '__synthetic_child__', depth: 0, aclInherit: true },
  ];
  const rules = Array.isArray(folder.acl_rules) ? folder.acl_rules : [];
  const childActions = computeEffectiveAclActions({
    spaceBaseline: baselineActionsForPermission(spacePermission, false),
    ancestors: syntheticChain,
    rules,
    isPersonalOwner: false,
    isSpaceAdmin: false,
    locationReadOnly: Boolean(folder.location_read_only),
    directlyShared: false,
  });
  if (childActions.has('browse')) return true;
  if (folder.location_category === 'department' && folder.dept_lead_subtree_read) {
    const inheritedDeny = rules.some(
      (r) => r.effect === 'deny' && r.inherit && r.actions.includes('browse')
    );
    if (!inheritedDeny) return true;
  }
  return false;
}

/**
 * Builds an SQL predicate evaluating whether `nodeAlias` itself OR (when `nodeAlias` is a folder)
 * any active descendant of `nodeAlias` carries an undefeated `allow` `'browse'` ACL within the
 * caller's MAC clearance level.
 */
export function nodeOrDescendantHasBrowseAclSql(params: {
  nodeAlias: string;
  userIdParam: string;
  loginParam: string;
  rolesParam: string;
}): string {
  const { nodeAlias: n, userIdParam, loginParam, rolesParam } = params;
  const matchDeny = nodeAclMatchSql({
    alias: 'd_acl',
    userIdParam,
    loginParam,
    rolesParam,
  });
  const matchAllow = nodeAclMatchSql({
    alias: 'a_acl',
    userIdParam,
    loginParam,
    rolesParam,
  });
  const noInheritedDenyOnNode = hasNoInheritedDenySql({
    nodeAlias: n,
    action: 'browse',
    userIdParam,
    loginParam,
    rolesParam,
  });

  return `(
    ${noInheritedDenyOnNode}
    AND (
      EXISTS (
        SELECT 1 FROM fs_node_acls a_acl
        WHERE a_acl.node_id = ${n}.id
          AND a_acl.effect = 'allow'
          AND 'browse' = ANY(a_acl.actions)
          AND ${matchAllow}
      )
      OR (
        ${n}.kind = 'folder'
        AND EXISTS (
          WITH RECURSIVE desc_nodes AS (
            SELECT c.id, c.kind
            FROM fs_nodes c
            WHERE c.parent_id = ${n}.id
              AND c.status = 'active'
              AND ${clearanceBoundSql('c', userIdParam)}
              AND NOT EXISTS (
                SELECT 1 FROM fs_node_acls d_acl
                WHERE d_acl.node_id = c.id
                  AND d_acl.effect = 'deny'
                  AND 'browse' = ANY(d_acl.actions)
                  AND ${matchDeny}
              )
            UNION ALL
            SELECT gc.id, gc.kind
            FROM fs_nodes gc
            JOIN desc_nodes dn ON gc.parent_id = dn.id AND dn.kind = 'folder'
            WHERE gc.status = 'active'
              AND ${clearanceBoundSql('gc', userIdParam)}
              AND NOT EXISTS (
                SELECT 1 FROM fs_node_acls d_acl
                WHERE d_acl.node_id = gc.id
                  AND d_acl.effect = 'deny'
                  AND 'browse' = ANY(d_acl.actions)
                  AND ${matchDeny}
              )
          )
          SELECT 1
          FROM desc_nodes dn
          JOIN fs_node_acls a_acl ON a_acl.node_id = dn.id
          WHERE a_acl.effect = 'allow'
            AND 'browse' = ANY(a_acl.actions)
            AND ${matchAllow}
        )
      )
    )
  )`;
}

/**
 * Checks whether a folder that the actor cannot directly browse nevertheless acts as an ancestor
 * directory on an unblocked, MAC-cleared path down to at least one active descendant with an
 * undefeated `allow` `'browse'` ACL.
 */
export async function canTraverseAncestorFolder(
  db: FileQueries,
  actor: FileActor,
  folderId: string,
  locationId: string
): Promise<{ allowed: boolean; name?: string }> {
  const actorRoles = Array.isArray(actor.roles) ? actor.roles : [];
  const matchDeny = nodeAclMatchSql({
    alias: 'd_acl',
    userIdParam: '$3',
    loginParam: '$4',
    rolesParam: '$5',
  });
  const matchAllow = nodeAclMatchSql({
    alias: 'a_acl',
    userIdParam: '$3',
    loginParam: '$4',
    rolesParam: '$5',
  });

  const res = await db.query<{ id: string; name: string }>(
    `SELECT f.id, f.name
     FROM fs_nodes f
     WHERE f.id = $1::uuid
       AND f.location_id = $2
       AND f.kind = 'folder'
       AND f.status = 'active'
       AND NOT fs_hidden_by_parent(f.parent_id)
       AND ${clearanceBoundSql('f', '$3')}
       AND ${hasNoInheritedDenySql({
         nodeAlias: 'f',
         action: 'browse',
         userIdParam: '$3',
         loginParam: '$4',
         rolesParam: '$5',
       })}
       AND EXISTS (
         WITH RECURSIVE desc_nodes AS (
           SELECT c.id, c.kind
           FROM fs_nodes c
           WHERE c.parent_id = f.id
             AND c.status = 'active'
             AND ${clearanceBoundSql('c', '$3')}
             AND NOT EXISTS (
               SELECT 1 FROM fs_node_acls d_acl
               WHERE d_acl.node_id = c.id
                 AND d_acl.effect = 'deny'
                 AND 'browse' = ANY(d_acl.actions)
                 AND ${matchDeny}
             )
           UNION ALL
           SELECT gc.id, gc.kind
           FROM fs_nodes gc
           JOIN desc_nodes dn ON gc.parent_id = dn.id AND dn.kind = 'folder'
           WHERE gc.status = 'active'
             AND ${clearanceBoundSql('gc', '$3')}
             AND NOT EXISTS (
               SELECT 1 FROM fs_node_acls d_acl
               WHERE gc.id = d_acl.node_id
                 AND d_acl.effect = 'deny'
                 AND 'browse' = ANY(d_acl.actions)
                 AND ${matchDeny}
             )
         )
         SELECT 1
         FROM desc_nodes dn
         JOIN fs_node_acls a_acl ON a_acl.node_id = dn.id
         WHERE a_acl.effect = 'allow'
           AND 'browse' = ANY(a_acl.actions)
           AND ${matchAllow}
       )
     LIMIT 1`,
    [folderId, locationId, actor.id, actor.login, actorRoles]
  );

  const row = res.rows[0];
  return row ? { allowed: true, name: row.name } : { allowed: false };
}

/**
 * SQL predicate checking whether node `nodeAlias` inherits an `allow` ACL action from self or any
 * unbroken ancestor chain (`acl_inherit = true` below the granting ancestor) without an overriding `deny`.
 */
export function inheritedSubtreeAclActionSql(params: {
  nodeAlias: string;
  requiredAction: 'browse' | 'delete';
  userIdParam: string;
  loginParam: string;
  rolesParam: string;
}): string {
  const { nodeAlias: n, requiredAction, userIdParam, loginParam, rolesParam } = params;
  const matchAllow = nodeAclMatchSql({
    alias: 'a_acl',
    userIdParam,
    loginParam,
    rolesParam,
  });
  const matchDeny = nodeAclMatchSql({
    alias: 'd_acl',
    userIdParam,
    loginParam,
    rolesParam,
  });

  return `EXISTS (
    WITH RECURSIVE anc_chain AS (
      SELECT ${n}.id AS id, ${n}.parent_id AS parent_id, ${n}.acl_inherit AS child_inherits, 0 AS depth
      UNION ALL
      SELECT p.id, p.parent_id, p.acl_inherit, ac.depth + 1
      FROM fs_nodes p
      JOIN anc_chain ac ON p.id = ac.parent_id
      WHERE ac.child_inherits = true
    )
    SELECT 1
    FROM anc_chain ac
    JOIN fs_node_acls a_acl ON a_acl.node_id = ac.id
    WHERE a_acl.effect = 'allow'
      AND '${requiredAction}' = ANY(a_acl.actions)
      AND (ac.depth = 0 OR a_acl.inherit = true)
      AND ${matchAllow}
      AND NOT EXISTS (
        SELECT 1
        FROM anc_chain dc
        JOIN fs_node_acls d_acl ON d_acl.node_id = dc.id
        WHERE dc.depth <= ac.depth
          AND d_acl.effect = 'deny'
          AND '${requiredAction}' = ANY(d_acl.actions)
          AND (dc.depth = 0 OR d_acl.inherit = true)
          AND ${matchDeny}
      )
  )`;
}
