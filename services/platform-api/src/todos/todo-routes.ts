import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import {
  TodoItemSchema,
  TodoListQuerySchema,
  TodoListResponseSchema,
  type TodoItem,
  type TodoProviderDescriptor,
} from '@swhi/system-contracts';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';

/**
 * P1-03: Unified Business Todo Provider interface (ADR-012).
 * Phase 1.1 registers ZERO fabricated business todo providers; real business apps
 * (starting with S01 in Phase 2) plug in authorized backend providers here.
 */
export interface BusinessTodoProvider {
  readonly id: string;
  readonly appId: string;
  readonly label: string;
  fetchUserTodos(ctx: { userId: string; status: 'open' | 'all' }): Promise<TodoItem[]>;
}

export class TodoAggregatorService {
  private readonly providers = new Map<string, BusinessTodoProvider>();

  registerProvider(provider: BusinessTodoProvider): void {
    this.providers.set(provider.id, provider);
  }

  async aggregateForUser(input: {
    userId: string;
    grantedAppIds: ReadonlySet<string>;
    status: 'open' | 'all';
    appIdFilter?: string;
    limit: number;
  }): Promise<{ items: TodoItem[]; providers: TodoProviderDescriptor[]; fetchedAt: string }> {
    const activeProviders = [...this.providers.values()].filter((p) => {
      if (!input.grantedAppIds.has(p.appId)) return false;
      if (input.appIdFilter && p.appId !== input.appIdFilter) return false;
      return true;
    });

    const descriptors: TodoProviderDescriptor[] = [];
    const collected: TodoItem[] = [];

    await Promise.all(
      activeProviders.map(async (provider) => {
        try {
          const rawItems = await provider.fetchUserTodos({
            userId: input.userId,
            status: input.status,
          });
          for (const candidate of rawItems) {
            const parsed = TodoItemSchema.safeParse(candidate);
            if (!parsed.success) continue;
            // Enforce strict provider ownership: a provider may only emit items for its own appId
            if (parsed.data.appId !== provider.appId || parsed.data.deepLink.appId !== provider.appId) {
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
          descriptors.push({
            id: provider.id,
            appId: provider.appId,
            label: provider.label,
            status: 'ok',
          });
        } catch {
          descriptors.push({
            id: provider.id,
            appId: provider.appId,
            label: provider.label,
            status: 'degraded',
            errorMessage: '业务待办数据源暂时不可用',
          });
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
  app.get('/api/v1/me/todos', async (request, reply) => {
    const session = requireUnlockedSession(request, reply, config, false);
    if (!session) return;

    const parsedQuery = TodoListQuerySchema.safeParse(request.query ?? {});
    if (!parsedQuery.success) {
      return sendApiError(reply, 400, 'VALIDATION_ERROR', 'Invalid todo query parameters', request.id);
    }

    const grantRes = await pool.query<{ app_id: string }>(
      `SELECT g.app_id
       FROM app_grants g
       INNER JOIN apps a ON a.id = g.app_id
       WHERE g.user_id = $1 AND a.enabled = true`,
      [session.userId]
    );
    const grantedAppIds = new Set(grantRes.rows.map((r) => r.app_id));

    const result = await aggregator.aggregateForUser({
      userId: session.userId,
      grantedAppIds,
      status: parsedQuery.data.status,
      appIdFilter: parsedQuery.data.appId,
      limit: parsedQuery.data.limit,
    });

    return reply.code(200).send(TodoListResponseSchema.parse(result));
  });
}
