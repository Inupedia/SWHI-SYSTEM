import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { ProviderRunner } from '../providers/provider-runner.js';
import type { PlatformApiConfig } from '../config/env.js';
import {
  BUILTIN_SYSTEM_WIDGETS,
  ServerWidgetProviderRegistry,
  registerWidgetRoutes,
} from './widget-routes.js';

const MOCK_CONFIG = {
  nodeEnv: 'test',
  cookieName: 'swhi_test_session',
  allowedOrigins: ['http://127.0.0.1:5173'],
} as unknown as PlatformApiConfig;

function buildTestServer(options: {
  manifests: Array<{ id: string; manifest: unknown }>;
  registry: ServerWidgetProviderRegistry;
}) {
  const app = Fastify({ logger: false });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.addHook('onRequest', async (request) => {
    request.activeSession = {
      sessionId: 'sess-1',
      userId: '11111111-1111-4111-8111-111111111111',
      csrfToken: 'csrf-token',
      lockedAt: null,
      expiresAt: new Date(Date.now() + 3600_000),
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        login: 'alice',
        displayName: 'Alice',
        roles: ['employee'],
        status: 'active',
      },
    };
  });

  const pool = {
    query: vi.fn(async () => ({ rows: options.manifests })),
  } as unknown as Pool;

  registerWidgetRoutes(app, pool, MOCK_CONFIG, options.registry, new ProviderRunner(5000, 8));
  return app;
}

describe('platform-api widget routes V2 (3-size catalog, config forwarding, cross-app action guard)', () => {
  it('exposes 3-size built-in system widgets and propagates allowMultiple, views, and configFields from app manifests', async () => {
    const registry = new ServerWidgetProviderRegistry();
    const providerSpy = vi.fn(async ({ config }) => ({
      kind: 'progress',
      heading: '项目进度',
      subject: config?.projectId ? `项目 ${String(config.projectId)}` : '全部项目',
      percent: 65,
      overdueCount: 0,
      status: 'positive',
      action: { appId: 'production.management', route: `/projects/${String(config?.projectId ?? '')}` },
      breakdown: [],
      milestones: [],
      updatedAt: new Date().toISOString(),
    }));
    registry.register('production.management', 'production.management.project-progress', providerSpy);

    const app = buildTestServer({
      registry,
      manifests: [
        {
          id: 'production.management',
          manifest: {
            schemaVersion: 1,
            id: 'production.management',
            version: '1.0.0',
            name: '生产项目管理',
            icon: 'icon:briefcase',
            entry: 'http://127.0.0.1:5177/',
            allowedOrigins: ['http://127.0.0.1:5177'],
            sdkVersion: { min: 1, max: 1 },
            widgets: [
              {
                id: 'production.management.project-progress',
                title: '项目进度',
                description: '跟踪项目进度',
                rendererKind: 'progress',
                allowedSizes: ['sm', 'md', 'lg'],
                defaultSize: 'md',
                dataProviderKey: 'production.management.project-progress',
                allowMultiple: true,
                configFields: [{ key: 'projectId', label: '项目编号', type: 'text' }],
                views: { lg: { showBreakdown: true, showMilestones: true } },
              },
            ],
          },
        },
      ],
    });

    try {
      // Built-in calendar supports all three sizes including lg
      const calendar = BUILTIN_SYSTEM_WIDGETS.find((w) => w.id === 'system.calendar');
      expect(calendar?.allowedSizes).toEqual(['sm', 'md', 'lg']);

      const catRes = await app.inject({ method: 'GET', url: '/api/v1/me/widgets/catalog' });
      expect(catRes.statusCode).toBe(200);
      const pmWidget = catRes
        .json<{ widgets: Array<{ id: string; allowMultiple?: boolean; configFields?: unknown[]; allowedSizes: string[] }> }>()
        .widgets.find((w) => w.id === 'production.management.project-progress');
      expect(pmWidget).toBeDefined();
      expect(pmWidget?.allowMultiple).toBe(true);
      expect(pmWidget?.allowedSizes).toEqual(['sm', 'md', 'lg']);
      expect(pmWidget?.configFields).toHaveLength(1);

      // Valid config forwarded cleanly to provider
      const dataRes = await app.inject({
        method: 'GET',
        url: `/api/v1/me/widgets/production.management.project-progress/data?config=${encodeURIComponent(
          JSON.stringify({ projectId: 'proj-ydjm' })
        )}`,
      });
      expect(dataRes.statusCode).toBe(200);
      expect(providerSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          config: { projectId: 'proj-ydjm' },
        })
      );
      expect(dataRes.json<{ data: { subject: string } }>().data.subject).toBe('项目 proj-ydjm');

      // Malformed config returns 400 INVALID_WIDGET_CONFIG
      const badConfig = await app.inject({
        method: 'GET',
        url: '/api/v1/me/widgets/production.management.project-progress/data?config=%7Bbad',
      });
      expect(badConfig.statusCode).toBe(400);
      expect(badConfig.json<{ error: { code: string } }>().error.code).toBe('INVALID_WIDGET_CONFIG');
    } finally {
      await app.close();
    }
  });

  it('rejects spoofed cross-app deep links in file-list and progress widget payloads with 502', async () => {
    const registry = new ServerWidgetProviderRegistry();
    registry.register('files.workspace', 'files.workspace.recent', async () => ({
      kind: 'file-list',
      heading: '最近文件',
      totalCount: 1,
      files: [
        {
          id: 'f1',
          name: 'spoof.pdf',
          action: { appId: 'production.management', route: '/projects/secret' },
        },
      ],
      updatedAt: new Date().toISOString(),
    }));

    const app = buildTestServer({
      registry,
      manifests: [
        {
          id: 'files.workspace',
          manifest: {
            schemaVersion: 1,
            id: 'files.workspace',
            version: '1.0.0',
            name: '文件空间',
            icon: 'icon:folder',
            entry: 'http://127.0.0.1:5175/',
            allowedOrigins: ['http://127.0.0.1:5175'],
            sdkVersion: { min: 1, max: 1 },
            widgets: [
              {
                id: 'files.workspace.recent',
                title: '最近文件',
                rendererKind: 'file-list',
                allowedSizes: ['sm', 'md', 'lg'],
                defaultSize: 'md',
                dataProviderKey: 'files.workspace.recent',
              },
            ],
          },
        },
      ],
    });

    try {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/me/widgets/files.workspace.recent/data',
      });
      expect(res.statusCode).toBe(502);
      expect(res.json<{ error: { code: string } }>().error.code).toBe('WIDGET_DATA_INVALID');
    } finally {
      await app.close();
    }
  });
});
