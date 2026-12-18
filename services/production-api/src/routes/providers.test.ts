import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import type { ProductionApiConfig } from '../config/env.js';
import { registerProviderRoutes } from './providers.js';

const TOKEN = 'prod-provider-secret-token-for-unit-tests-123456';
const CONFIG = {
  appId: 'production.management',
  providerToken: TOKEN,
} as unknown as ProductionApiConfig;

function buildAppWithMockPool(pool: Pool) {
  const app = Fastify({ logger: false });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerProviderRoutes(app, pool, CONFIG);
  return app;
}

describe('production-api internal widget-project-progress provider (W07)', () => {
  it('fails closed for unknown actor and unauthorized projectId', async () => {
    const pool = {
      query: vi.fn(async () => ({ rows: [] })),
    } as unknown as Pool;
    const app = buildAppWithMockPool(pool);
    try {
      const denied = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/providers/widget-project-progress',
        payload: { appId: 'production.management' },
      });
      expect(denied.statusCode).toBe(401);

      // Unknown actor -> zero data
      const unknown = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/providers/widget-project-progress',
        headers: { authorization: `Bearer ${TOKEN}` },
        payload: { appId: 'production.management', userId: 'unknown-id' },
      });
      expect(unknown.statusCode).toBe(200);
      expect(unknown.json()).toMatchObject({ kind: 'progress', percent: 0, breakdown: [], milestones: [] });

      // Authenticated actor requesting unauthorized projectId -> fail-closed
      const unauthorizedProj = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/providers/widget-project-progress',
        headers: { authorization: `Bearer ${TOKEN}` },
        payload: {
          appId: 'production.management',
          userId: 'u-1',
          userLogin: 'alice',
          userRoles: ['employee'],
          config: { projectId: 'proj-secret' },
        },
      });
      expect(unauthorizedProj.statusCode).toBe(200);
      expect(unauthorizedProj.json()).toMatchObject({
        kind: 'progress',
        subject: '未找到或无权访问该项目',
        percent: 0,
        breakdown: [],
      });
    } finally {
      await app.close();
    }
  });

  it('returns per-project progress with discipline breakdown and milestones when config.projectId is authorized', async () => {
    const querySpy = vi.fn(async (sql: string) => {
      if (sql.includes('INSERT INTO pm_platform_users')) return { rows: [] };
      if (sql.includes('FROM pm_projects p') && sql.includes('LIMIT 1')) {
        return {
          rows: [
            {
              id: 'proj-ydjm',
              name: '引大济岷工程',
              status: '进行中',
              stage_name: '施工图设计',
            },
          ],
        };
      }
      if (sql.includes('GROUP BY t.discipline')) {
        return {
          rows: [
            { discipline: '水工', total: '10', done: '8', overdue: '0' },
            { discipline: '机电', total: '10', done: '6', overdue: '1' },
          ],
        };
      }
      if (sql.includes('FROM pm_milestones')) {
        return {
          rows: [
            { id: 'ms-1', title: '初步设计批复', target_date: '2026-06-30', done: true },
            { id: 'ms-2', title: '施工图提资', target_date: '2027-03-15', done: false },
          ],
        };
      }
      return { rows: [] };
    });

    const app = buildAppWithMockPool({ query: querySpy } as unknown as Pool);
    try {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/providers/widget-project-progress',
        headers: { authorization: `Bearer ${TOKEN}` },
        payload: {
          appId: 'production.management',
          userId: 'u-1',
          userLogin: 'alice',
          userRoles: ['employee'],
          config: { projectId: 'proj-ydjm' },
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json<{
        kind: string;
        subject: string;
        percent: number;
        stage: string;
        overdueCount: number;
        action: { appId: string; route: string };
        breakdown: Array<{ label: string; percent: number }>;
        milestones: Array<{ title: string; done: boolean }>;
      }>();

      expect(body).toMatchObject({
        kind: 'progress',
        subject: '引大济岷工程',
        percent: 70,
        stage: '施工图设计',
        overdueCount: 1,
        action: { appId: 'production.management', route: '/projects/proj-ydjm' },
      });
      expect(body.breakdown.map((b) => [b.label, b.percent])).toEqual([
        ['水工', 80],
        ['机电', 60],
      ]);
      expect(body.milestones).toHaveLength(2);
    } finally {
      await app.close();
    }
  });
});
