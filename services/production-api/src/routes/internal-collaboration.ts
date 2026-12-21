import {
  BusinessResourceRefSchema,
  type ResolvedBusinessResource,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { buildProjectAuthPredicate, type ScopedActor } from '../auth/scope.js';
import { sendError, timingSafeEqualString } from '../auth/session.js';
import type { ProductionApiConfig } from '../config/env.js';

const InternalCollabActorSchema = z.object({
  userId: z.string().uuid(),
  login: z.string().trim().max(120).optional(),
  roles: z.array(z.string().trim().max(80)).max(16).optional(),
});

const InternalCollabSearchBodySchema = z.object({
  actor: InternalCollabActorSchema,
  query: z.string().max(200).default(''),
  types: z.array(z.string().max(64)).max(16).optional(),
  limit: z.number().int().min(1).max(50).default(20),
});

const InternalCollabResolveBodySchema = z.object({
  actor: InternalCollabActorSchema,
  refs: z.array(BusinessResourceRefSchema).max(100),
});

function requireProviderToken(
  request: FastifyRequest,
  reply: FastifyReply,
  config: ProductionApiConfig
): boolean {
  const auth = request.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    sendError(reply, 401, 'UNAUTHORIZED_PROVIDER', 'Missing Bearer provider token', request.id);
    return false;
  }
  const token = auth.slice('Bearer '.length);
  if (!timingSafeEqualString(token, config.providerToken)) {
    sendError(reply, 401, 'UNAUTHORIZED_PROVIDER', 'Invalid Bearer provider token', request.id);
    return false;
  }
  return true;
}

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

async function resolveScopedActor(
  pool: Pool,
  actorInput: z.infer<typeof InternalCollabActorSchema>
): Promise<ScopedActor | null> {
  if (actorInput.login?.trim()) {
    return {
      login: actorInput.login.trim(),
      roles: actorInput.roles ?? [],
    };
  }
  const res = await pool.query<{ user_login: string; user_roles: string[] }>(
    `SELECT user_login, user_roles FROM pm_platform_users WHERE platform_user_id = $1`,
    [actorInput.userId]
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    login: row.user_login,
    roles: Array.isArray(row.user_roles) ? row.user_roles : [],
  };
}

export function registerInternalCollaborationRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: ProductionApiConfig
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/internal/collaboration/search',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        body: InternalCollabSearchBodySchema,
      },
      preValidation: async (request, reply) => {
        if (!requireProviderToken(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const actor = await resolveScopedActor(pool, request.body.actor);
      if (!actor) return reply.code(200).send({ items: [] });

      const requestedTypes = request.body.types?.length ? new Set(request.body.types) : null;
      const includeProjects = !requestedTypes || requestedTypes.has('project');
      const includeTasks = !requestedTypes || requestedTypes.has('task');
      const limit = request.body.limit;
      const q = request.body.query.trim();
      const likePattern = q ? `%${escapeLike(q)}%` : '%';
      const items: ResolvedBusinessResource[] = [];

      if (includeProjects) {
        const params: unknown[] = [];
        const authPred = buildProjectAuthPredicate(actor, params, 'p');
        params.push(likePattern, limit);
        const likeIdx = params.length - 1;
        const limitIdx = params.length;
        const res = await pool.query<{
          id: string;
          code: string;
          name: string;
          type: string;
          status: string;
          current_stage_id: string;
          updated_at: Date;
        }>(
          `SELECT p.id, p.code, p.name, p.type, p.status, p.current_stage_id, p.updated_at
           FROM pm_projects p
           WHERE ${authPred}
             AND (p.name ILIKE $${likeIdx} ESCAPE '\\' OR p.code ILIKE $${likeIdx} ESCAPE '\\' OR p.id ILIKE $${likeIdx} ESCAPE '\\')
           ORDER BY p.updated_at DESC
           LIMIT $${limitIdx}`,
          params
        );
        for (const row of res.rows) {
          items.push({
            ref: {
              v: 1,
              type: 'project',
              id: row.id,
              provider: 'production.management',
              projectId: row.id,
              label: row.name,
              route: `/projects/${encodeURIComponent(row.id)}/stages/${encodeURIComponent(row.current_stage_id)}/overview`,
            },
            title: row.name,
            subtitle: `${row.code} · ${row.type} · ${row.status}`,
            status: 'available',
            icon: 'icon:folder',
            updatedAt: row.updated_at.toISOString(),
            actions: [{ id: 'open', label: '打开项目', kind: 'open' }],
          });
        }
      }

      if (includeTasks && items.length < limit) {
        const params: unknown[] = [];
        const authPred = buildProjectAuthPredicate(actor, params, 'p');
        params.push(likePattern, limit - items.length);
        const likeIdx = params.length - 1;
        const limitIdx = params.length;
        const res = await pool.query<{
          id: string;
          project_id: string;
          stage_id: string;
          title: string;
          discipline: string;
          state: string;
          project_name: string;
          updated_at: Date;
        }>(
          `SELECT t.id, t.project_id, t.stage_id, t.title, t.discipline, t.state, p.name AS project_name, t.updated_at
           FROM pm_tasks t
           INNER JOIN pm_projects p ON p.id = t.project_id
           WHERE ${authPred}
             AND (t.title ILIKE $${likeIdx} ESCAPE '\\' OR t.discipline ILIKE $${likeIdx} ESCAPE '\\' OR p.name ILIKE $${likeIdx} ESCAPE '\\')
           ORDER BY t.updated_at DESC
           LIMIT $${limitIdx}`,
          params
        );
        for (const row of res.rows) {
          items.push({
            ref: {
              v: 1,
              type: 'task',
              id: row.id,
              provider: 'production.management',
              projectId: row.project_id,
              label: row.title,
              route: `/projects/${encodeURIComponent(row.project_id)}/stages/${encodeURIComponent(row.stage_id)}/execution?task=${encodeURIComponent(row.id)}`,
            },
            title: row.title,
            subtitle: `${row.project_name} · ${row.discipline} · ${row.state}`,
            status: 'available',
            icon: 'icon:check-square',
            updatedAt: row.updated_at.toISOString(),
            actions: [{ id: 'open', label: '办理任务', kind: 'open' }],
          });
        }
      }

      return reply.code(200).send({ items: items.slice(0, limit) });
    }
  );

  typedApp.post(
    '/api/v1/internal/collaboration/resolve',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        body: InternalCollabResolveBodySchema,
      },
      preValidation: async (request, reply) => {
        if (!requireProviderToken(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const actor = await resolveScopedActor(pool, request.body.actor);
      if (!actor) return reply.code(200).send({ items: [] });

      const projectIds = request.body.refs
        .filter((r) => r.type === 'project')
        .map((r) => r.projectId ?? r.id);
      const taskIds = request.body.refs.filter((r) => r.type === 'task').map((r) => r.id);

      const resolvedProjects = new Map<string, ResolvedBusinessResource>();
      if (projectIds.length > 0) {
        const params: unknown[] = [];
        const authPred = buildProjectAuthPredicate(actor, params, 'p');
        params.push(projectIds);
        const res = await pool.query<{
          id: string;
          code: string;
          name: string;
          type: string;
          status: string;
          current_stage_id: string;
          updated_at: Date;
        }>(
          `SELECT p.id, p.code, p.name, p.type, p.status, p.current_stage_id, p.updated_at
           FROM pm_projects p
           WHERE ${authPred} AND p.id = ANY($${params.length}::text[])`,
          params
        );
        for (const row of res.rows) {
          resolvedProjects.set(row.id, {
            ref: {
              v: 1,
              type: 'project',
              id: row.id,
              provider: 'production.management',
              projectId: row.id,
              label: row.name,
              route: `/projects/${encodeURIComponent(row.id)}/stages/${encodeURIComponent(row.current_stage_id)}/overview`,
            },
            title: row.name,
            subtitle: `${row.code} · ${row.type} · ${row.status}`,
            status: 'available',
            icon: 'icon:folder',
            updatedAt: row.updated_at.toISOString(),
            actions: [{ id: 'open', label: '打开项目', kind: 'open' }],
          });
        }
      }

      const resolvedTasks = new Map<string, ResolvedBusinessResource>();
      if (taskIds.length > 0) {
        const params: unknown[] = [];
        const authPred = buildProjectAuthPredicate(actor, params, 'p');
        params.push(taskIds);
        const res = await pool.query<{
          id: string;
          project_id: string;
          stage_id: string;
          title: string;
          discipline: string;
          state: string;
          project_name: string;
          updated_at: Date;
        }>(
          `SELECT t.id, t.project_id, t.stage_id, t.title, t.discipline, t.state, p.name AS project_name, t.updated_at
           FROM pm_tasks t
           INNER JOIN pm_projects p ON p.id = t.project_id
           WHERE ${authPred} AND t.id = ANY($${params.length}::text[])`,
          params
        );
        for (const row of res.rows) {
          resolvedTasks.set(row.id, {
            ref: {
              v: 1,
              type: 'task',
              id: row.id,
              provider: 'production.management',
              projectId: row.project_id,
              label: row.title,
              route: `/projects/${encodeURIComponent(row.project_id)}/stages/${encodeURIComponent(row.stage_id)}/execution?task=${encodeURIComponent(row.id)}`,
            },
            title: row.title,
            subtitle: `${row.project_name} · ${row.discipline} · ${row.state}`,
            status: 'available',
            icon: 'icon:check-square',
            updatedAt: row.updated_at.toISOString(),
            actions: [{ id: 'open', label: '办理任务', kind: 'open' }],
          });
        }
      }

      const items: ResolvedBusinessResource[] = request.body.refs.map((ref) => {
        if (ref.type === 'project') {
          return (
            resolvedProjects.get(ref.projectId ?? ref.id) ?? {
              ref,
              title: ref.label || `项目 ${ref.id}`,
              subtitle: 'production.management',
              status: 'not_found',
              actions: [],
            }
          );
        }
        if (ref.type === 'task') {
          return (
            resolvedTasks.get(ref.id) ?? {
              ref,
              title: ref.label || `任务 ${ref.id}`,
              subtitle: 'production.management',
              status: 'not_found',
              actions: [],
            }
          );
        }
        return {
          ref,
          title: ref.label || `${ref.type}:${ref.id}`,
          subtitle: ref.provider,
          status: 'not_found',
          actions: [],
        };
      });

      return reply.code(200).send({ items });
    }
  );
}
