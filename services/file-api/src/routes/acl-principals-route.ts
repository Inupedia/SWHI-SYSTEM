import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { nodeAclMatchSql } from '../auth/principals.js';
import { datahubMenuPermissionLevel, membershipActorMatchSql } from '../auth/scope.js';
import { createFileSessionGuard, sendError } from '../auth/session.js';
import type { FileApiConfig } from '../config/env.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';
import { ShareDirectoryQuerySchema } from '../schemas-permissions.js';
import { formatDisplayName } from './files/shared.js';

const AclPrincipalsResponseSchema = z.object({
  users: z.array(
    z.object({
      id: z.string(),
      login: z.string(),
      enterpriseLogin: z.string().nullable().optional(),
      displayName: z.string(),
    })
  ),
  departments: z.array(
    z.object({
      deptId: z.string(),
      name: z.string(),
    })
  ),
  roles: z.array(
    z.object({
      roleId: z.string(),
      label: z.string(),
    })
  ),
  projectRoles: z.array(
    z.object({
      principalId: z.string(),
      label: z.string(),
    })
  ),
});

export function registerAclPrincipalsRoute(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireReadSession = createFileSessionGuard(pool, config, platformClient);

  // GET /api/v1/acl/principals — Searchable users, departments, enterprise roles, and project roles for ACL assignment
  typedApp.get(
    '/api/v1/acl/principals',
    {
      schema: {
        tags: ['ACL'],
        summary:
          'Search candidate users, departments, organization roles, and project roles for folder ACL rules',
        operationId: 'searchAclPrincipals',
        security: [{ sessionCookie: [] }],
        querystring: ShareDirectoryQuerySchema,
        response: {
          200: AclPrincipalsResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireReadSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const actorRoles = Array.isArray(session.user.roles) ? session.user.roles : [];
      const isPlatformAdmin = actorRoles.includes('platform_admin');
      const isDatahubSpaceManager = datahubMenuPermissionLevel(session.user) === 'admin';

      if (!isPlatformAdmin && !isDatahubSpaceManager) {
        const manageCheck = await pool.query<{ ok: number }>(
          `SELECT 1 AS ok
           WHERE EXISTS (
             SELECT 1 FROM fs_space_memberships m
             WHERE m.active = true
               AND m.permission = 'admin'
               AND ${membershipActorMatchSql('m', '$1', '$2')}
           )
           OR EXISTS (
             SELECT 1 FROM fs_node_acls a
             JOIN fs_nodes fn ON fn.id = a.node_id
             WHERE fn.status = 'active'
               AND a.effect = 'allow'
               AND 'manage' = ANY(a.actions)
               AND ${nodeAclMatchSql({
                 alias: 'a',
                 userIdParam: '$1',
                 loginParam: '$2',
                 rolesParam: '$3',
               })}
           )`,
          [session.user.id, session.user.login, actorRoles]
        );
        if (!manageCheck.rows[0]) {
          return sendError(
            reply,
            403,
            'FORBIDDEN',
            'Manage permission is required to search ACL candidate principals',
            request.id
          );
        }
      }

      const q = request.query.q.trim();

      const [usersRes, deptsRes, rolesRes, projectsRes] = await Promise.all([
        pool
          .query<{
            id: string;
            login: string;
            enterprise_login: string | null;
            display_name: string | null;
          }>(
            `SELECT u.platform_user_id AS id,
                    u.user_login AS login,
                    u.enterprise_login,
                    COALESCE(u.display_name, s.user_display_name, u.enterprise_login, u.user_login) AS display_name
             FROM fs_platform_users u
             LEFT JOIN LATERAL (
               SELECT user_display_name FROM fs_business_sessions
               WHERE user_id::text = u.platform_user_id
               ORDER BY created_at DESC LIMIT 1
             ) s ON true
             WHERE $1 = ''
                OR strpos(lower(u.user_login), lower($1)) > 0
                OR strpos(lower(COALESCE(u.enterprise_login, '')), lower($1)) > 0
                OR strpos(lower(COALESCE(u.display_name, s.user_display_name, '')), lower($1)) > 0
             ORDER BY COALESCE(u.display_name, u.enterprise_login, u.user_login) ASC
             LIMIT 60`,
            [q]
          )
          .catch(() => ({ rows: [] })),
        pool
          .query<{ dept_id: string; name: string }>(
            `SELECT dept_id, name FROM fs_departments
             WHERE $1 = '' OR strpos(lower(name), lower($1)) > 0 OR strpos(lower(dept_id), lower($1)) > 0
             ORDER BY name ASC LIMIT 50`,
            [q]
          )
          .catch(() => ({ rows: [] })),
        pool
          .query<{ role_id: string }>(
            `SELECT DISTINCT principal_id AS role_id
             FROM fs_principal_members
             WHERE principal_type = 'org_role' AND valid_to IS NULL
             ORDER BY principal_id ASC
             LIMIT 50`
          )
          .catch(() => ({ rows: [] })),
        pool
          .query<{ project_id: string; project_name: string }>(
            `SELECT ps.project_id, ps.project_name
             FROM fs_project_spaces ps
             WHERE ps.status = 'active'
               AND ($1 = '' OR strpos(lower(ps.project_name), lower($1)) > 0 OR strpos(lower(ps.project_id), lower($1)) > 0)
               AND (
                 $2::boolean
                 OR EXISTS (
                   SELECT 1 FROM fs_space_memberships m
                   WHERE m.location_id = 'space.project'
                     AND m.active = true
                     AND m.permission = 'admin'
                     AND ${membershipActorMatchSql('m', '$3', '$4')}
                 )
                 OR EXISTS (
                   SELECT 1 FROM fs_principal_members pm
                   WHERE pm.user_id = $3::uuid
                     AND pm.principal_type = 'project_role'
                     AND pm.valid_to IS NULL
                     AND split_part(pm.principal_id, '#', 1) = ps.project_id
                 )
               )
             ORDER BY ps.updated_at DESC LIMIT 20`,
            [q, isPlatformAdmin, session.user.id, session.user.login]
          )
          .catch(() => ({ rows: [] })),
      ]);

      const builtinRoleLabels: Record<string, string> = {
        platform_admin: '平台管理员 (platform_admin)',
        employee: '院内普通员工 (employee)',
        swhi_role: 'SWHI 数字工作空间 (swhi_role)',
        datahub_member: '数据中台成员 (datahub_member)',
        archivist: '档案管理员 (archivist)',
      };
      const roleIds = new Set<string>(['platform_admin', 'employee', 'datahub_member']);
      for (const r of rolesRes.rows) {
        if (r.role_id) roleIds.add(r.role_id);
      }

      const roles = [...roleIds]
        .filter(
          (id) =>
            !q ||
            id.toLowerCase().includes(q.toLowerCase()) ||
            (builtinRoleLabels[id] ?? '').toLowerCase().includes(q.toLowerCase())
        )
        .map((id) => ({
          roleId: id,
          label: builtinRoleLabels[id] ?? `企业角色 · ${id}`,
        }));

      const projectRoles = projectsRes.rows.flatMap((p) => [
        { principalId: `${p.project_id}#member`, label: `项目全员 · ${p.project_name}` },
        { principalId: `${p.project_id}#lead`, label: `项目负责人 · ${p.project_name}` },
        { principalId: `${p.project_id}#discipline:水工`, label: `水工专业 · ${p.project_name}` },
        { principalId: `${p.project_id}#discipline:施工`, label: `施工专业 · ${p.project_name}` },
        { principalId: `${p.project_id}#discipline:机电`, label: `机电专业 · ${p.project_name}` },
      ]);

      return reply.code(200).send({
        users: usersRes.rows.map((u) => ({
          id: u.id,
          login: u.enterprise_login || (u.login.startsWith('enterprise.') ? u.id : u.login),
          enterpriseLogin: u.enterprise_login,
          displayName: formatDisplayName(u.display_name, u.enterprise_login ?? u.login),
        })),
        departments: deptsRes.rows.map((d) => ({
          deptId: d.dept_id,
          name: d.name,
        })),
        roles,
        projectRoles,
      });
    }
  );
}
