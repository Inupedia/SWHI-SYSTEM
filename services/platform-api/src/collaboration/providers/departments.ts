import { buildBusinessResourceKey, type ResolvedBusinessResource } from '@swhi/system-contracts';
import type { CollaborationResourceProvider } from '../provider-registry.js';
import { projectResourceProvider } from './domain-providers.js';

interface DepartmentRow {
  dept_id: string;
  name: string;
  parent_name: string | null;
}

const departments = `SELECT d.dept_id, d.name, p.name AS parent_name
  FROM directory_departments d
  LEFT JOIN directory_departments p ON p.auth_realm = d.auth_realm AND p.dept_id = d.parent_id
  WHERE d.auth_realm = $1`;

function resource(row: DepartmentRow): ResolvedBusinessResource {
  return {
    ref: { v: 1, type: 'department', provider: 'system.platform', id: row.dept_id, label: row.name },
    title: row.name,
    ...(row.parent_name ? { subtitle: row.parent_name } : {}),
    status: 'available',
    actions: [],
  };
}

export const departmentResourceProvider: CollaborationResourceProvider = {
  id: 'system.platform.departments',
  supportedTypes: ['department'],
  async search(ctx, query, limit) {
    const result = await ctx.pool.query<DepartmentRow>(
      `${departments} AND strpos(lower(d.name), lower($2)) > 0
       ORDER BY (d.name = $2) DESC, d.name, d.dept_id LIMIT $3`,
      [ctx.actor.authRealm, query.query.trim(), limit]
    );
    return result.rows.map(resource);
  },
  async resolve(ctx, refs) {
    const legacy = refs.filter((ref) => ref.provider !== 'system.platform');
    const map = legacy.length ? await projectResourceProvider.resolve(ctx, legacy) : new Map<string, ResolvedBusinessResource>();
    const ids = refs.filter((ref) => ref.provider === 'system.platform').map((ref) => ref.id);
    if (ids.length) {
      const result = await ctx.pool.query<DepartmentRow>(
        `${departments} AND d.dept_id = ANY($2::text[])`,
        [ctx.actor.authRealm, ids]
      );
      for (const row of result.rows) {
        const item = resource(row);
        map.set(buildBusinessResourceKey(item.ref), item);
      }
    }
    return map;
  },
};
