import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import {
  TodoItemSchema,
  type TodoItem,
  type TodoProviderDescriptor,
} from '@swhi/system-contracts';
import type { PlatformApiConfig } from '../config/env.js';
import { requireUnlockedSession } from '../middleware/session.js';
import { ProviderRunner, whileClientConnected } from '../providers/provider-runner.js';
import {
  ApiErrorEnvelopeSchema,
  TodoListQuerySchema,
  TodoListResponseSchema,
} from '../schemas.js';

/**
 * P1-03: Unified Business Todo Provider interface (ADR-012).
 * Phase 1.1 registers ZERO fabricated business todo providers; real business apps
 * (starting with Production Management) plug in authorized backend providers here.
 */
export interface BusinessTodoProvider {
  readonly id: string;
  readonly appId: string;
  readonly label: string;
  fetchUserTodos(ctx: {
    userId: string;
    userLogin?: string;
    userRoles?: readonly string[];
    status: 'open' | 'all';
    signal: AbortSignal;
  }): Promise<unknown[]>;
}

export class TodoAggregatorService {
  private readonly providers = new Map<string, BusinessTodoProvider>();

  constructor(private readonly runner = new ProviderRunner()) {}

  registerProvider(provider: BusinessTodoProvider): void {
    if (this.providers.has(provider.id)) throw new Error(`Todo provider already registered: ${provider.id}`);
    this.providers.set(provider.id, provider);
  }

  async aggregateForUser(input: {
    userId: string;
    userLogin?: string;
    userRoles?: readonly string[];
    grantedAppIds: ReadonlySet<string>;
    status: 'open' | 'all';
    appIdFilter?: string;
    limit: number;
    signal?: AbortSignal;
  }): Promise<{ items: TodoItem[]; providers: TodoProviderDescriptor[]; fetchedAt: string }> {
    const activeProviders = [...this.providers.values()].filter((p) => {
      if (!input.grantedAppIds.has(p.appId)) return false;
      if (input.appIdFilter && p.appId !== input.appIdFilter) return false;
      return true;
    });

    const collected: TodoItem[] = [];

    const descriptors = await Promise.all(
      activeProviders.map(async (provider): Promise<TodoProviderDescriptor> => {
        const descriptor = { id: provider.id, appId: provider.appId, label: provider.label };
        try {
          const rawItems = await this.runner.run((signal) => provider.fetchUserTodos({
            userId: input.userId,
            userLogin: input.userLogin,
            userRoles: input.userRoles,
            status: input.status,
            signal,
          }), input.signal);
          for (const candidate of rawItems) {
            const parsed = TodoItemSchema.safeParse(candidate);
            if (!parsed.success) continue;
            // Enforce strict provider ownership: a provider may only emit items for its own appId
            if (parsed.data.providerId !== provider.id ||
                parsed.data.appId !== provider.appId ||
                parsed.data.deepLink.appId !== provider.appId) {
              continue;
            }
            if (
              input.status === 'open' &&
              (parsed.data.status === 'completed' || parsed.data.status === 'cancelled')
            ) {
              continue;
            }
            collected.push(parsed.data);
          }
          return { ...descriptor, status: 'ok' };
        } catch {
          return {
            ...descriptor,
            status: 'degraded',
            errorMessage: '业务待办数据源暂时不可用',
          };
        }
      })
    );

    collected.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

    return {
      items: collected.slice(0, input.limit),
      providers: descriptors,
      fetchedAt: new Date().toISOString(),
    };
  }
}

export function registerTodoRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig,
  aggregator: TodoAggregatorService
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/api/v1/me/todos',
    {
      schema: {
        tags: ['Todos'],
        summary: 'List aggregated actionable business todos across granted applications',
        operationId: 'listMyTodos',
        security: [{ sessionCookie: [] }],
        querystring: TodoListQuerySchema,
        response: {
          200: TodoListResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireUnlockedSession(request, reply, config, false)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;
      const { status, appId, limit } = request.query;

      const grantRes = await pool.query<{ app_id: string }>(
        `SELECT g.app_id
         FROM app_grants g
         INNER JOIN apps a ON a.id = g.app_id
         WHERE g.user_id = $1 AND a.enabled = true`,
        [session.userId]
      );
      const grantedAppIds = new Set(grantRes.rows.map((r) => r.app_id));

      const result = await whileClientConnected(reply, (signal) => aggregator.aggregateForUser({
        userId: session.userId,
        userLogin: session.user.login,
        userRoles: session.user.roles,
        grantedAppIds,
        status,
        appIdFilter: appId,
        limit,
        signal,
      }));
      if (reply.raw.destroyed) return;

      return reply.code(200).send(result);
    }
  );
}
