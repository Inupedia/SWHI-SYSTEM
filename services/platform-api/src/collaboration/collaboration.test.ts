import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { buildPlatformApiApp } from '../app.js';
import { sha256Hex } from '../auth/crypto.js';
import type { PlatformApiConfig } from '../config/env.js';
import { deriveCsrfToken } from '../middleware/session.js';

const ORIGIN = 'http://127.0.0.1:5173';
const RAW_TOKEN = 'platform-collab-session-token-0123456789abcdef';
const TOKEN_HASH = sha256Hex(RAW_TOKEN);
const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const FAMILY_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = '33333333-3333-4333-8333-333333333333';
const CSRF_SECRET = 'test-csrf-secret-0123456789abcdef';
const CSRF_HASH = 'csrf-hash-0123456789abcdef';
const CSRF_TOKEN = deriveCsrfToken(CSRF_SECRET, SESSION_ID, CSRF_HASH);

function makeConfig(): PlatformApiConfig {
  return {
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 3001,
    databaseUrl: 'postgresql://test:test@127.0.0.1:5432/test',
    sessionCookieName: 'swhi_session',
    sessionTtlMs: 3600_000,
    cookieSecure: false,
    csrfSecret: CSRF_SECRET,
    trustedOrigins: [ORIGIN],
    allowedAppOrigins: [],
    businessTimezone: 'Asia/Shanghai',
    loginRateLimitMax: 10,
    loginRateLimitWindowMs: 60_000,
    serviceCredentials: new Map(),
    remoteProviders: [],
    enterprise: null,
    appFactoryPublisherServiceId: 'factory.publisher',
    appFactoryInternalUrl: null,
    appFactoryInternalToken: null,
    diagnosticsEnabled: false,
  } as unknown as PlatformApiConfig;
}

function makeMockPool() {
  const relations: Array<Record<string, unknown>> = [];
  const tasks: Array<Record<string, unknown>> = [];
  const outbox: Array<Record<string, unknown>> = [];

  const pool = {
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      if (sql.includes('FROM sessions s')) {
        if (params[0] === TOKEN_HASH) {
          return {
            rows: [
              {
                session_id: SESSION_ID,
                family_id: FAMILY_ID,
                user_id: USER_ID,
                csrf_hash: CSRF_HASH,
                expires_at: new Date(Date.now() + 3600_000),
                locked_at: null,
                login: 'li_geo',
                external_login: null,
                display_name: '地质专业李工',
                status: 'active',
                roles: ['employee'],
              },
            ],
          };
        }
        return { rows: [] };
      }
      if (sql.includes('FROM users') && sql.includes('ILIKE')) {
        return {
          rows: [
            {
              id: USER_ID,
              login: 'li_geo',
              display_name: '地质专业李工',
              external_login: null,
            },
          ],
        };
      }
      if (sql.includes('FROM apps a') && sql.includes('INNER JOIN app_grants')) {
        return {
          rows: [
            {
              id: 'system.message',
              manifest: {
                schemaVersion: 1,
                id: 'system.message',
                version: '1.0.0',
                name: '即时通讯',
                description: '水工协同即时通讯',
                aliases: ['Message', '消息', 'IM'],
                icon: 'icon:message',
                category: 'communication',
                trustMode: 'trusted_internal',
                entry: 'http://127.0.0.1:5179/',
                allowedOrigins: ['http://127.0.0.1:5179'],
                defaultRoute: '/',
                window: { defaultMode: 'normal', minWidth: 720, minHeight: 520, singleton: true },
                capabilities: ['theme:read', 'session:summary'],
                sdkVersion: { min: 1, max: 1 },
              },
            },
          ],
        };
      }
      if (sql.includes('FROM collab_tasks') && sql.includes('ILIKE')) {
        return { rows: tasks };
      }
      if (sql.includes('FROM collab_tasks t') && sql.includes('WHERE t.id = $1')) {
        const row = tasks.find((t) => t.id === params[0]);
        return { rows: row ? [row] : [] };
      }
      if (sql.includes('INSERT INTO collab_tasks')) {
        const id = '44444444-4444-4444-8444-444444444444';
        const row = {
          id,
          title: params[0],
          description: params[1],
          status: 'open',
          priority: params[2],
          project_id: params[3],
          assignee_user_id: params[4],
          creator_user_id: params[5],
          due_at: params[6],
          source_ref: params[7] ? JSON.parse(String(params[7])) : null,
          linked_resources: params[8] ? JSON.parse(String(params[8])) : [],
          created_at: new Date('2026-12-20T09:00:00.000Z'),
          updated_at: new Date('2026-12-20T09:00:00.000Z'),
        };
        tasks.push(row);
        return { rows: [row] };
      }
      if (sql.includes('UPDATE collab_tasks')) {
        const row = tasks.find((t) => t.id === params[0]);
        if (!row) return { rows: [] };
        if (sql.includes('status =')) {
          row.status = 'done';
        }
        row.updated_at = new Date('2026-12-20T09:05:00.000Z');
        return { rows: [row] };
      }
      if (sql.includes('INSERT INTO collab_resource_relations')) {
        const rel = {
          id: `55555555-5555-4555-8555-${String(relations.length + 1).padStart(12, '0')}`,
          source_provider: sql.includes("'system.collaboration'") ? 'system.collaboration' : params[0],
          source_type: sql.includes("'task'") ? 'task' : params[1],
          source_id: sql.includes("'task'") ? params[0] : params[2],
          source_version_id: null,
          source_label: sql.includes("'task'") ? params[1] : params[4],
          relation_type: sql.includes("'derived_from'") ? 'derived_from' : params[5],
          target_provider: sql.includes("'derived_from'") ? params[2] : params[6],
          target_type: sql.includes("'derived_from'") ? params[3] : params[7],
          target_id: sql.includes("'derived_from'") ? params[4] : params[8],
          target_version_id: null,
          target_label: sql.includes("'derived_from'") ? params[6] : params[10],
          project_id: sql.includes("'derived_from'") ? params[7] : params[11],
          created_by_user_id: USER_ID,
          metadata: {},
          created_at: new Date('2026-12-20T09:00:00.000Z'),
        };
        relations.push(rel);
        return { rows: [rel] };
      }
      if (sql.includes('FROM collab_resource_relations')) {
        return { rows: relations };
      }
      if (sql.includes('INSERT INTO collab_event_outbox')) {
        outbox.push({ event_type: params[0], actor_id: params[1], project_id: params[2] });
        return { rows: [] };
      }
      return { rows: [] };
    }),
  } as unknown as Pool;

  return { pool, relations, tasks, outbox };
}

describe('@swhi/platform-api Collaboration layer', () => {
  it('searches unified resources across users, apps, and tasks', async () => {
    const { pool } = makeMockPool();
    const { app, close } = buildPlatformApiApp({ config: makeConfig(), pool, logger: false });
    try {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/collaboration/resources/search',
        headers: { cookie: `swhi_session=${RAW_TOKEN}` },
        payload: { query: '', limit: 10 },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json() as { items: Array<{ ref: { type: string; id: string }; title: string }> };
      expect(body.items.some((i) => i.ref.type === 'user' && i.title === '地质专业李工')).toBe(true);
      expect(body.items.some((i) => i.ref.type === 'app' && i.ref.id === 'system.message')).toBe(true);
    } finally {
      await close();
    }
  });

  it('creates a task from a source message, auto-links derived_from relation, and emits outbox events', async () => {
    const { pool, relations, outbox } = makeMockPool();
    const { app, close } = buildPlatformApiApp({ config: makeConfig(), pool, logger: false });
    try {
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/v1/collaboration/tasks',
        headers: {
          origin: ORIGIN,
          cookie: `swhi_session=${RAW_TOKEN}`,
          'x-csrf-token': CSRF_TOKEN,
        },
        payload: {
          title: '3号隧洞设计条件复核',
          priority: 'high',
          projectId: 'proj-ydjm',
          sourceRef: {
            v: 1,
            type: 'message',
            id: 'msg-001',
            provider: 'system.message',
            projectId: 'proj-ydjm',
            label: '@地质专业李工 请提供3号隧洞最新设计条件',
          },
        },
      });
      expect(createRes.statusCode).toBe(201);
      const created = createRes.json() as { item: { id: string; status: string } };
      expect(created.item.status).toBe('open');
      expect(relations).toHaveLength(1);
      expect(relations[0]?.relation_type).toBe('derived_from');
      expect(outbox).toHaveLength(1);
      expect(outbox[0]?.event_type).toBe('task.created');

      const doneRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/collaboration/tasks/${created.item.id}`,
        headers: {
          origin: ORIGIN,
          cookie: `swhi_session=${RAW_TOKEN}`,
          'x-csrf-token': CSRF_TOKEN,
        },
        payload: { status: 'done' },
      });
      expect(doneRes.statusCode).toBe(200);
      expect(outbox).toHaveLength(2);
      expect(outbox[1]?.event_type).toBe('task.completed');
    } finally {
      await close();
    }
  });

  it('ensures platform DB role init, migration, and deploy scripts grant USAGE, SELECT on sequences', () => {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
    const initSql = readFileSync(path.join(repoRoot, 'infra/postgres/init-roles.sql'), 'utf8');
    const initSh = readFileSync(path.join(repoRoot, 'infra/postgres/init-roles.sh'), 'utf8');
    const migrateSh = readFileSync(path.join(repoRoot, 'scripts/deploy/lib/migrate.sh'), 'utf8');
    const grantMigration = readFileSync(
      path.join(repoRoot, 'services/platform-api/migrations/0017_grant_sequence_privileges.sql'),
      'utf8'
    );

    expect(initSql).toMatch(/GRANT USAGE, SELECT ON SEQUENCES TO swhi_app/i);
    expect(initSh).toMatch(/GRANT USAGE, SELECT ON SEQUENCES TO/i);
    expect(migrateSh).toMatch(/migrate_platform_api[\s\S]*ensure_db_app_grants/);
    expect(grantMigration).toMatch(/GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO swhi_app/i);
  });

  it('allows conversation participants and service-verified authorizedTaskIds to resolve chat tasks', async () => {
    const { taskResourceProvider } = await import('./providers/core-providers.js');
    const taskId = '22e9b3be-1111-4111-8111-111111111111';
    const recipientUserId = '44444444-4444-4444-8444-444444444444';
    const capturedQueries: Array<{ sql: string; params: unknown[] }> = [];
    const mockPool = {
      query: vi.fn(async (sql: string, params: unknown[] = []) => {
        capturedQueries.push({ sql, params });
        return {
          rows: [
            {
              id: taskId,
              title: '复核主厂房配筋图',
              status: 'open',
              priority: 'high',
              project_id: null,
              due_at: '2026-12-25T10:00:00.000Z',
              updated_at: new Date('2026-12-23T07:00:00.000Z'),
            },
          ],
        };
      }),
    } as unknown as Pool;

    const resolved = await taskResourceProvider.resolve(
      {
        pool: mockPool,
        actor: { userId: recipientUserId, authRealm: 'local', roles: ['employee'] },
        isAdmin: false,
        authorizedTaskIds: new Set([taskId]),
      },
      [{ v: 1, type: 'task', id: taskId, provider: 'system.collaboration' }]
    );

    const entry = Array.from(resolved.values())[0];
    expect(entry?.status).toBe('available');
    expect(entry?.title).toBe('复核主厂房配筋图');
    expect(entry?.subtitle).toContain('待处理');
    expect(entry?.subtitle).toContain('高');
    expect(capturedQueries[0]?.sql).toContain('ANY(participant_user_ids)');
    expect(capturedQueries[0]?.sql).toContain('id::text = ANY($3::text[])');
    expect(capturedQueries[0]?.params).toEqual([[taskId], recipientUserId, [taskId]]);
  });
});
