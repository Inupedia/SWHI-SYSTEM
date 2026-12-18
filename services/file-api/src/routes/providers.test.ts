import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import type { FileApiConfig } from '../config/env.js';
import { registerProviderRoutes } from './providers.js';

const TOKEN = 'file-provider-secret-token-for-unit-tests-123456';
const CONFIG = {
  providerToken: TOKEN,
} as unknown as FileApiConfig;

function buildAppWithMockPool(pool: Pool) {
  const app = Fastify({ logger: false });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerProviderRoutes(app, pool, CONFIG);
  return app;
}

describe('file-api internal widget-recent-files provider (W07)', () => {
  it('enforces Bearer token and fails closed for unknown actor', async () => {
    const pool = { query: vi.fn(async () => ({ rows: [] })) } as unknown as Pool;
    const app = buildAppWithMockPool(pool);
    try {
      const unauth = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/providers/widget-recent-files',
        payload: { appId: 'files.workspace' },
      });
      expect(unauth.statusCode).toBe(401);

      const unknown = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/providers/widget-recent-files',
        headers: { authorization: `Bearer ${TOKEN}` },
        payload: { appId: 'files.workspace', userId: 'not-a-uuid' },
      });
      expect(unknown.statusCode).toBe(200);
      expect(unknown.json()).toMatchObject({
        kind: 'file-list',
        totalCount: 0,
        files: [],
        primaryAction: { appId: 'files.workspace', route: '/view/recent' },
      });
    } finally {
      await app.close();
    }
  });

  it('returns user-scoped recent files with deep links and supports config.locationId filter', async () => {
    const now = new Date('2026-12-18T01:30:00.000Z');
    const querySpy = vi.fn(async (sql: string, _params?: unknown[]) => {
      if (sql.includes('INSERT INTO fs_platform_users')) return { rows: [] };
      if (sql.includes('COUNT(*)::text AS total')) return { rows: [{ total: '4' }] };
      if (sql.includes('FROM fs_nodes n')) {
        return {
          rows: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              location_id: 'space.project',
              location_name: '引大济岷项目空间',
              name: '枢纽布置总图.dwg',
              extension: '.dwg',
              size_bytes: '2097152',
              owner_login: 'zhangsan',
              updated_at: now,
              last_accessed_at: now,
            },
          ],
        };
      }
      return { rows: [] };
    });

    const app = buildAppWithMockPool({ query: querySpy } as unknown as Pool);
    try {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/providers/widget-recent-files',
        headers: { authorization: `Bearer ${TOKEN}` },
        payload: {
          appId: 'files.workspace',
          providerId: 'files.workspace.recent',
          userId: '22222222-2222-4222-8222-222222222222',
          userLogin: 'zhangsan',
          userRoles: ['employee'],
          config: { locationId: 'space.project' },
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json<{
        kind: string;
        totalCount: number;
        files: Array<{ name: string; locationLabel: string; ownerLabel: string; action: { appId: string; route: string } }>;
      }>();
      expect(body.kind).toBe('file-list');
      expect(body.totalCount).toBe(4);
      expect(body.files).toHaveLength(1);
      expect(body.files[0]).toMatchObject({
        name: '枢纽布置总图.dwg',
        locationLabel: '引大济岷项目空间',
        ownerLabel: 'zhangsan',
        action: {
          appId: 'files.workspace',
          route: '/location/space.project?node=11111111-1111-4111-8111-111111111111',
        },
      });

      // Verify locationId was safely parameterized into SQL query
      const recentCall = querySpy.mock.calls.find(([sql]) => String(sql).includes('FROM fs_nodes n'));
      expect(recentCall?.[1]).toContain('space.project');
    } finally {
      await app.close();
    }
  });
});
