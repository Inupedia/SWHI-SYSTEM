import type {
  FileDepartmentSyncRecord,
  FilePrincipalSyncRecord,
  FileSensitivityLevel,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { authenticateService } from '../auth/service-credentials.js';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { requireAdminSession } from '../middleware/session.js';
import { getFileApiConfig } from './system-files-routes.js';

interface DirectoryDepartmentRow {
  dept_id: string;
  name: string;
  parent_id: string | null;
  leader_user_id: string | null;
}

interface DirectoryUserRow {
  id: string;
  login: string;
  display_name: string;
  employee_no: string | null;
  dept_id: string | null;
  clearance_level: FileSensitivityLevel;
}

export async function syncPlatformDirectoryToFileApi(
  pool: Pool,
  config: PlatformApiConfig
): Promise<{
  synced: boolean;
  departmentsSynced: number;
  usersSynced: number;
  membershipsSynced: number;
}> {
  const fileApi = getFileApiConfig(config);
  if (!fileApi) {
    return { synced: false, departmentsSynced: 0, usersSynced: 0, membershipsSynced: 0 };
  }

  const [deptRes, userRes, roleRes] = await Promise.all([
    pool.query<DirectoryDepartmentRow>(
      `SELECT dept_id, name, parent_id, leader_user_id
       FROM directory_departments
       ORDER BY dept_id ASC`
    ),
    pool.query<DirectoryUserRow>(
      `SELECT id, login, display_name, employee_no, dept_id, clearance_level
       FROM users
       WHERE status = 'active'`
    ),
    pool.query<{ user_id: string; role_name: string }>(
      `SELECT ur.user_id, ur.role_name
       FROM user_roles ur
       JOIN users u ON u.id = ur.user_id
       WHERE u.status = 'active'`
    ),
  ]);

  const deptById = new Map<string, FileDepartmentSyncRecord>();
  for (const d of deptRes.rows) {
    const existing = deptById.get(d.dept_id);
    const leaders = new Set(existing?.leaderUserIds ?? []);
    if (d.leader_user_id) leaders.add(d.leader_user_id);
    deptById.set(d.dept_id, {
      deptId: d.dept_id,
      name: d.name,
      parentId: d.parent_id,
      leaderUserIds: [...leaders],
    });
  }

  const memberships: FilePrincipalSyncRecord[] = roleRes.rows.map((r) => ({
    principalType: 'org_role',
    principalId: r.role_name,
    userId: r.user_id,
    visibleFromSeq: 0,
    active: true,
  }));

  const users = userRes.rows.map((u) => ({
    userId: u.id,
    login: u.login,
    displayName: u.display_name,
    employeeNo: u.employee_no,
    deptId: u.dept_id,
    clearanceLevel: u.clearance_level ?? 'controlled',
  }));

  const res = await fetch(`${fileApi.baseUrl}/api/v1/internal/principals/sync`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${fileApi.token}`,
    },
    body: JSON.stringify({
      departments: [...deptById.values()],
      memberships,
      users,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    return { synced: false, departmentsSynced: 0, usersSynced: 0, membershipsSynced: 0 };
  }
  const data = (await res.json()) as {
    departmentsSynced?: number;
    usersSynced?: number;
    membershipsSynced?: number;
  };
  return {
    synced: true,
    departmentsSynced: data.departmentsSynced ?? deptById.size,
    usersSynced: data.usersSynced ?? users.length,
    membershipsSynced: data.membershipsSynced ?? memberships.length,
  };
}

export function registerDirectoryPrincipalSyncRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/internal/directory/sync-file-principals',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        response: {
          200: z.object({
            synced: z.boolean(),
            departmentsSynced: z.number().int().nonnegative(),
            usersSynced: z.number().int().nonnegative(),
            membershipsSynced: z.number().int().nonnegative(),
          }),
        },
      },
    },
    async (request, reply) => {
      const caller = authenticateService(request, config.serviceCredentials);
      if (!caller) {
        return sendApiError(reply, 401, 'UNAUTHORIZED', 'Invalid service credentials', request.id);
      }
      const summary = await syncPlatformDirectoryToFileApi(pool, config);
      return reply.code(200).send(summary);
    }
  );

  typedApp.post(
    '/api/v1/admin/directory/sync-file-principals',
    {
      schema: {
        hide: true,
        tags: ['Admin'],
        response: {
          200: z.object({
            synced: z.boolean(),
            departmentsSynced: z.number().int().nonnegative(),
            usersSynced: z.number().int().nonnegative(),
            membershipsSynced: z.number().int().nonnegative(),
          }),
        },
      },
    },
    async (request, reply) => {
      const session = requireAdminSession(request, reply, config, true);
      if (!session) return;
      const summary = await syncPlatformDirectoryToFileApi(pool, config);
      return reply.code(200).send(summary);
    }
  );
}
