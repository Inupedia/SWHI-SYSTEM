import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import {
  AiToolRichOutputSchema,
  AppAiToolDeclarationSchema,
  AppManifestSchema,
} from '@swhi/system-contracts';
import {
  claimMutationPlanForExecution,
  getMutationPlanStatus,
  persistMutationPlanSnapshot,
} from './ai-plan-store.js';
import { resolveAppAiToolEndpoint } from './ai-tool-catalog.js';
import { buildPlatformApiApp } from '../app.js';
import type { PlatformApiConfig } from '../config/env.js';

function createMockPlanTableHandler() {
  const rows = new Map<string, Record<string, unknown>>();
  return {
    rows,
    handleQuery(sql: string, params: unknown[] = []) {
      const norm = sql.replace(/\s+/g, ' ').trim();
      if (norm.startsWith('INSERT INTO ai_tool_mutation_plans')) {
        const id = String(params[0]);
        if (!rows.has(id)) {
          rows.set(id, {
            id,
            actor_user_id: String(params[1]),
            app_id: String(params[2]),
            tool_id: String(params[3]),
            title: String(params[4]),
            commit_payload: JSON.parse(String(params[5])),
            status: 'pending_confirmation',
            last_summary: null,
            attempt_count: 0,
            expires_at: String(params[6]),
            lease_expires_at: null,
            execution_receipt: null,
            run_id: params[7] ?? null,
            updated_at: new Date().toISOString(),
          });
        }
        return { rows: [] };
      }
      if (norm.startsWith('SELECT') && norm.includes('FROM ai_tool_mutation_plans')) {
        const found = rows.get(String(params[0]));
        return { rows: found ? [{ ...found }] : [] };
      }
      if (norm.startsWith('UPDATE ai_tool_mutation_plans') && norm.includes("SET status = 'unverified'") && norm.includes('lease_expires_at <= $2')) {
        const found = rows.get(String(params[0]));
        const nowMs = new Date(String(params[1])).getTime();
        if (
          found &&
          found.status === 'executing' &&
          found.lease_expires_at &&
          new Date(String(found.lease_expires_at)).getTime() <= nowMs
        ) {
          found.status = 'unverified';
          found.lease_expires_at = null;
          found.last_summary = String(params[2]);
          found.updated_at = String(params[1]);
          return { rows: [{ ...found }] };
        }
        return { rows: [] };
      }
      if (norm.startsWith('UPDATE ai_tool_mutation_plans') && norm.includes("SET status = 'executing'")) {
        const found = rows.get(String(params[0]));
        const claimable = new Set(['pending_confirmation', 'failed', 'unverified', 'partially_succeeded']);
        if (!found || !claimable.has(String(found.status))) {
          return { rows: [] };
        }
        found.status = 'executing';
        found.attempt_count = Number(found.attempt_count ?? 0) + 1;
        found.lease_expires_at = String(params[1]);
        found.updated_at = String(params[2]);
        return { rows: [{ id: found.id }] };
      }
      if (norm.startsWith('UPDATE ai_tool_mutation_plans') && norm.includes('execution_receipt = $4')) {
        const found = rows.get(String(params[0]));
        if (found) {
          found.status = String(params[1]);
          found.last_summary = String(params[2]);
          found.lease_expires_at = null;
          found.execution_receipt = JSON.parse(String(params[3]));
          found.updated_at = new Date().toISOString();
        }
        return { rows: [] };
      }
      return null;
    },
  };
}

function makeBrokerTestConfig(): PlatformApiConfig {
  return {
    enterprise: null,
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 3001,
    databaseUrl: 'postgresql://offline:offline@127.0.0.1:5432/offline_broker_test',
    sessionTtlMs: 8 * 3_600_000,
    sessionCookieName: 'swhi_dev_session',
    cookieSecure: false,
    csrfSecret: 'a'.repeat(32),
    serviceCredentials: new Map(),
    remoteProviders: [
      {
        id: 'files-provider',
        appId: 'files.workspace',
        endpoint: 'http://file-api.internal:3003/api/v1/internal/providers',
        token: 'f'.repeat(32),
        timeoutMs: 5000,
      },
    ],
    trustedOrigins: ['http://127.0.0.1:5173'],
    allowedAppOrigins: [],
    businessTimezone: 'Asia/Shanghai',
    loginRateLimitMax: 10,
    loginRateLimitWindowMs: 60_000,
    appFactoryPublisherServiceId: 'factory.publisher',
    appFactoryInternalUrl: null,
    appFactoryInternalToken: null,
    aiApiInternalUrl: 'http://127.0.0.1:3006',
    aiInternalToken: 'i'.repeat(32),
  };
}

describe('platform-api AI Tool Broker & migration 0021 declaration parity', () => {
  it('validates all aiTools JSON blocks in 0021 and 0024 migrations against AppAiToolDeclarationSchema', () => {
    for (const filename of [
      '0021_app_ai_tools_and_files_context.sql',
      '0024_ai_runtime_v2_tools_and_context.sql',
    ]) {
      const sqlPath = resolve(import.meta.dirname, `../../migrations/${filename}`);
      const sql = readFileSync(sqlPath, 'utf8');
      const blocks = [...sql.matchAll(/CONSTANT JSONB := '(\[[\s\S]*?\])'(?:::jsonb)?;/g)];
      expect(blocks.length).toBe(2);

      for (const match of blocks) {
        const arr = JSON.parse(match[1]!.replace(/''/g, "'")) as unknown[];
        expect(arr.length).toBeGreaterThan(0);
        for (const tool of arr) {
          const parsed = AppAiToolDeclarationSchema.safeParse(tool);
          expect(parsed.success).toBe(true);
        }
      }
    }
  });

  it('filters catalog by app_grants ∩ requiredPermission, blocks autonomous commit, and verifies actor-bound planToken commit', async () => {
    const aliceId = '11111111-1111-4111-8111-111111111111';
    const bobId = '22222222-2222-4222-8222-222222222222';
    const config = makeBrokerTestConfig();

    const filesManifest = AppManifestSchema.parse({
      schemaVersion: 1,
      id: 'files.workspace',
      version: '1.0.0',
      name: '文件管理',
      description: '企业网盘',
      aliases: ['files'],
      icon: 'icon:files',
      category: 'productivity',
      trustMode: 'trusted_internal',
      entry: 'http://127.0.0.1:5177/',
      allowedOrigins: ['http://127.0.0.1:5177'],
      defaultRoute: '/',
      sandbox: { allowSameOrigin: true, allowForms: true },
      capabilities: ['context:write'],
      widgets: [],
      aiTools: [
        {
          id: 'files.workspace.search',
          title: '智能搜索文件',
          description: '按关键词搜索文件',
          kind: 'query',
          executionTarget: 'backend',
          resultRenderer: 'file-list',
          inputSchema: {
            properties: { query: { type: 'string', description: '文件名关键词' } },
            required: [],
          },
        },
        {
          id: 'files.workspace.organize',
          title: '智能归档文件',
          description: '两阶段归档目录文件',
          kind: 'mutation',
          executionTarget: 'backend',
          requiredPermission: 'files:write',
          resultRenderer: 'mutation-plan',
          inputSchema: {
            properties: { strategy: { type: 'string', description: '归档策略' } },
            required: [],
          },
        },
      ],
      sdkVersion: { min: 1, max: 1 },
    });

    const planTable = createMockPlanTableHandler();
    const pool = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        const planHandled = planTable.handleQuery(sql, params);
        if (planHandled) return planHandled;
        const uid = params?.[0];
        if (sql.includes('FROM users u')) {
          return {
            rows: [
              {
                id: uid,
                login: uid === aliceId ? 'alice' : 'bob',
                display_name: uid === aliceId ? 'Alice' : 'Bob',
                status: 'active',
                roles: ['employee'],
              },
            ],
          };
        }
        if (sql.includes('FROM app_grants g')) {
          return {
            rows: [
              {
                app_id: 'files.workspace',
                manifest: filesManifest,
                granted_permissions: uid === aliceId ? ['files:read', 'files:write'] : ['files:read'],
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const observedProviderPhases: string[] = [];
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { phase: string };
      observedProviderPhases.push(body.phase);
      if (body.phase === 'plan') {
        return new Response(
          JSON.stringify({
            ok: true,
            summary: '已生成归档预览方案',
            output: {
              renderer: 'mutation-plan',
              title: '归档预览',
              summary: '将归档 2 个文件',
              appId: 'files.workspace',
              toolId: 'files.workspace.organize',
              confirmLabel: '确认归档',
              riskTone: 'warning',
              totalAffected: 2,
              changes: [{ action: '移动', sourceLabel: 'a.pdf', targetLabel: 'PDF/a.pdf' }],
              commitPayload: { moves: [{ nodeId: 'n1', targetName: 'PDF' }] },
            },
            clientActions: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          summary: '已完成归档',
          clientActions: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const instance = buildPlatformApiApp({ pool, config, logger: false, fetchImpl });
    const { app } = instance;
    try {
      // 1. Bob lacks files:write -> organize tool excluded from catalog
      const bobCat = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/ai-tools/catalog',
        headers: { Authorization: `Bearer ${config.aiInternalToken}` },
        payload: { actorUserId: bobId },
      });
      expect(bobCat.statusCode).toBe(200);
      const bobToolIds = bobCat.json().tools.map((t: { tool: { id: string } }) => t.tool.id);
      expect(bobToolIds).toContain('files.workspace.search');
      expect(bobToolIds).not.toContain('files.workspace.organize');

      // 2. Autonomous phase='commit' on /execute is strictly blocked!
      const blockedCommit = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/ai-tools/execute',
        headers: { Authorization: `Bearer ${config.aiInternalToken}` },
        payload: {
          actorUserId: aliceId,
          toolId: 'files.workspace.organize',
          phase: 'commit',
          input: { strategy: 'by_type' },
        },
      });
      expect(blockedCommit.statusCode).toBe(403);

      // 3. phase='plan' returns signed planToken
      const planRes = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/ai-tools/execute',
        headers: { Authorization: `Bearer ${config.aiInternalToken}` },
        payload: {
          actorUserId: aliceId,
          toolId: 'files.workspace.organize',
          phase: 'plan',
          input: { strategy: 'by_type' },
        },
      });
      expect(planRes.statusCode).toBe(200);
      const planToken = planRes.json().output.planToken as string;
      expect(typeof planToken).toBe('string');

      // 4. Bob cannot commit Alice's planToken
      const bobCommit = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/ai-tools/commit',
        headers: { Authorization: `Bearer ${config.aiInternalToken}` },
        payload: { actorUserId: bobId, planToken },
      });
      expect(bobCommit.statusCode).toBe(403);

      // 5. Alice commits her own planToken -> forwards phase='commit'
      const aliceCommit = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/ai-tools/commit',
        headers: { Authorization: `Bearer ${config.aiInternalToken}` },
        payload: { actorUserId: aliceId, planToken },
      });
      expect(aliceCommit.statusCode).toBe(200);
      expect(observedProviderPhases).toEqual(['plan', 'commit']);

      // 6. Replaying the same consumed planToken is blocked with 409 PLAN_ALREADY_COMMITTED
      const replayCommit = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/ai-tools/commit',
        headers: { Authorization: `Bearer ${config.aiInternalToken}` },
        payload: { actorUserId: aliceId, planToken },
      });
      expect(replayCommit.statusCode).toBe(409);
      expect(replayCommit.json().error.code).toBe('PLAN_ALREADY_COMMITTED');
      expect(observedProviderPhases).toEqual(['plan', 'commit']);
    } finally {
      await instance.close();
    }
  });

  it('persists 200-item batch plans via <100-char ref1 token within AiToolRichOutputSchema and allows safe retry after failed commit', async () => {
    const aliceId = '11111111-1111-4111-8111-111111111111';
    const config = makeBrokerTestConfig();
    const twoHundredMoves = Array.from({ length: 200 }, (_, i) => ({
      nodeId: `22222222-2222-4222-8222-${String(i + 1).padStart(12, '0')}`,
      targetFolderName: '水工初设图纸归档目录',
      expectedParentId: '33333333-3333-4333-8333-333333333333',
      expectedName: `东江水利枢纽工程大坝溢洪道施工详图_第${i + 1}张_V3校审版.dwg`,
      expectedVersion: 3,
    }));

    const filesManifest = AppManifestSchema.parse({
      schemaVersion: 1,
      id: 'files.workspace',
      version: '1.0.0',
      name: '文件管理',
      description: '企业网盘',
      aliases: ['files'],
      icon: 'icon:files',
      category: 'productivity',
      trustMode: 'trusted_internal',
      entry: 'http://127.0.0.1:5177/',
      allowedOrigins: ['http://127.0.0.1:5177'],
      defaultRoute: '/',
      sandbox: { allowSameOrigin: true, allowForms: true },
      capabilities: ['context:write'],
      widgets: [],
      aiTools: [
        {
          id: 'files.workspace.organize',
          title: '智能归档文件',
          description: '两阶段归档目录文件',
          kind: 'mutation',
          executionTarget: 'backend',
          requiredPermission: 'files:write',
          resultRenderer: 'mutation-plan',
          inputSchema: { properties: {}, required: [] },
        },
      ],
      sdkVersion: { min: 1, max: 1 },
    });

    const planTable = createMockPlanTableHandler();
    const pool = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        const planHandled = planTable.handleQuery(sql, params);
        if (planHandled) return planHandled;
        if (sql.includes('FROM users u')) {
          return {
            rows: [
              { id: aliceId, login: 'alice', display_name: 'Alice', status: 'active', roles: ['admin'] },
            ],
          };
        }
        if (sql.includes('FROM app_grants g') || sql.includes('FROM apps a')) {
          return {
            rows: [
              {
                app_id: 'files.workspace',
                manifest: filesManifest,
                granted_permissions: ['files:read', 'files:write'],
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    let commitAttempt = 0;
    let receivedCommitMovesCount = 0;
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        phase: string;
        input?: { moves?: unknown[] };
      };
      if (body.phase === 'plan') {
        return new Response(
          JSON.stringify({
            ok: true,
            summary: '已生成 200 个文件批量归档预览方案',
            output: {
              renderer: 'mutation-plan',
              title: '200 项文件批量归档',
              summary: '将归档 200 个文件',
              appId: 'files.workspace',
              toolId: 'files.workspace.organize',
              confirmLabel: '确认归档',
              riskTone: 'warning',
              totalAffected: 200,
              changes: twoHundredMoves.slice(0, 20).map((m) => ({
                action: '移动',
                sourceLabel: m.expectedName,
                targetLabel: `${m.targetFolderName}/${m.expectedName}`,
              })),
              commitPayload: { moves: twoHundredMoves },
            },
            clientActions: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      commitAttempt += 1;
      receivedCommitMovesCount = Array.isArray(body.input?.moves) ? body.input!.moves.length : 0;
      if (commitAttempt === 1) {
        return new Response(
          JSON.stringify({
            ok: false,
            executionStatus: 'failed',
            summary: '存储节点短暂繁忙，未执行任何写入',
            clientActions: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          executionStatus: 'succeeded',
          summary: '已完成 200 项文件归档',
          clientActions: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const instance = buildPlatformApiApp({ pool, config, logger: false, fetchImpl });
    try {
      const planRes = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/internal/ai-tools/execute',
        headers: { Authorization: `Bearer ${config.aiInternalToken}` },
        payload: {
          actorUserId: aliceId,
          toolId: 'files.workspace.organize',
          phase: 'plan',
          input: {},
        },
      });
      expect(planRes.statusCode).toBe(200);
      const richOutput = AiToolRichOutputSchema.parse(planRes.json().output);
      expect(richOutput.renderer).toBe('mutation-plan');
      if (richOutput.renderer !== 'mutation-plan') throw new Error('expected mutation-plan');
      expect(richOutput.planToken).toMatch(/^ref1\./);
      expect(richOutput.planToken!.length).toBeLessThan(120);

      // Attempt 1 fails business execution (ok: false) -> must NOT lock plan to 409!
      const attempt1 = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/internal/ai-tools/commit',
        headers: { Authorization: `Bearer ${config.aiInternalToken}` },
        payload: { actorUserId: aliceId, planToken: richOutput.planToken },
      });
      expect(attempt1.statusCode).toBe(200);
      expect(attempt1.json()).toMatchObject({ ok: false, executionStatus: 'failed' });
      expect(receivedCommitMovesCount).toBe(200);

      // Attempt 2 retries the exact same planToken -> succeeds with all 200 moves!
      const attempt2 = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/internal/ai-tools/commit',
        headers: { Authorization: `Bearer ${config.aiInternalToken}` },
        payload: { actorUserId: aliceId, planToken: richOutput.planToken },
      });
      expect(attempt2.statusCode).toBe(200);
      expect(attempt2.json()).toMatchObject({ ok: true, executionStatus: 'succeeded' });
      expect(receivedCommitMovesCount).toBe(200);

      // Attempt 3 after success -> blocked with 409 PLAN_ALREADY_COMMITTED
      const attempt3 = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/internal/ai-tools/commit',
        headers: { Authorization: `Bearer ${config.aiInternalToken}` },
        payload: { actorUserId: aliceId, planToken: richOutput.planToken },
      });
      expect(attempt3.statusCode).toBe(409);
      expect(attempt3.json().error.code).toBe('PLAN_ALREADY_COMMITTED');
    } finally {
      await instance.close();
    }
  });

  it('resolves pluggable kind=ai-tools endpoints (archive.management), fails closed when DB is down, and recovers expired leases / commit timeouts to unverified', async () => {
    const aliceId = '11111111-1111-4111-8111-111111111111';
    const baseConfig = makeBrokerTestConfig();

    // 1. Pluggable third-party app (`archive.management`) with `kind: 'ai-tools'` provider
    const archiveConfig: PlatformApiConfig = {
      ...baseConfig,
      remoteProviders: [
        ...baseConfig.remoteProviders,
        {
          kind: 'ai-tools',
          id: 'archive-ai-tools',
          appId: 'archive.management',
          endpoint: 'http://archive-api.internal:3010/api/v1/internal/ai-tools/execute',
          token: 'r'.repeat(32),
        },
      ],
    };
    const archiveEndpoint = resolveAppAiToolEndpoint(archiveConfig, 'archive.management');
    expect(archiveEndpoint).toEqual({
      url: 'http://archive-api.internal:3010/api/v1/internal/ai-tools/execute',
      token: 'r'.repeat(32),
    });

    // 2. DB fault injection: NO fallback to in-memory Map — both persist and claim MUST fail closed!
    const brokenDbPool = {
      query: vi.fn(async () => {
        throw new Error('PostgreSQL connection refused');
      }),
    } as unknown as Pool;

    await expect(
      persistMutationPlanSnapshot({
        pool: brokenDbPool,
        secret: baseConfig.csrfSecret,
        actorUserId: aliceId,
        appId: 'files.workspace',
        toolId: 'files.workspace.convert',
        title: '转换 10 份图纸',
        commitPayload: { sourceNodeIds: ['a'] },
      })
    ).rejects.toThrow('PostgreSQL connection refused');

    const healthyPlanTable = createMockPlanTableHandler();
    const healthyPool = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        const planHandled = healthyPlanTable.handleQuery(sql, params);
        if (planHandled) return planHandled;
        if (sql.includes('FROM users u')) {
          return {
            rows: [{ id: aliceId, login: 'alice', display_name: 'Alice', status: 'active', roles: ['employee'] }],
          };
        }
        if (sql.includes('FROM app_grants g')) {
          return {
            rows: [
              {
                app_id: 'archive.management',
                manifest: AppManifestSchema.parse({
                  schemaVersion: 1,
                  id: 'archive.management',
                  version: '1.0.0',
                  name: '档案管理',
                  description: '工程档案归档',
                  aliases: ['archive'],
                  icon: 'icon:archive',
                  category: 'productivity',
                  trustMode: 'trusted_internal',
                  entry: 'http://127.0.0.1:5190/',
                  allowedOrigins: ['http://127.0.0.1:5190'],
                  defaultRoute: '/',
                  sandbox: { allowSameOrigin: true, allowForms: true },
                  capabilities: ['context:write'],
                  widgets: [],
                  aiTools: [
                    {
                      id: 'archive.management.seal',
                      title: '案卷正式归档封存',
                      description: '提交案卷归档封存',
                      kind: 'mutation',
                      executionTarget: 'backend',
                      resultRenderer: 'mutation-plan',
                      inputSchema: { properties: {}, required: [] },
                    },
                  ],
                  sdkVersion: { min: 1, max: 1 },
                }),
                granted_permissions: ['*'],
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const persisted = await persistMutationPlanSnapshot({
      pool: healthyPool,
      secret: baseConfig.csrfSecret,
      actorUserId: aliceId,
      appId: 'archive.management',
      toolId: 'archive.management.seal',
      title: '东江枢纽初设案卷封存',
      commitPayload: { dossierId: 'DOS-01' },
    });

    // Claiming against a down DB MUST fail closed with 503 PLAN_STORE_UNAVAILABLE (usedDb is NEVER false!)
    const failedDbClaim = await claimMutationPlanForExecution({
      pool: brokenDbPool,
      secret: baseConfig.csrfSecret,
      planToken: persisted.planToken,
      actorUserId: aliceId,
    });
    expect(failedDbClaim).toMatchObject({
      ok: false,
      status: 503,
      code: 'PLAN_STORE_UNAVAILABLE',
    });

    // 3. Lease expiry recovery: claim with 10s lease at t=1_000, inspect status at t=20_000 -> auto-recovers to 'unverified'!
    const t0 = Date.now();
    const claim1 = await claimMutationPlanForExecution({
      pool: healthyPool,
      secret: baseConfig.csrfSecret,
      planToken: persisted.planToken,
      actorUserId: aliceId,
      nowMs: t0,
      leaseDurationMs: 10_000,
    });
    expect(claim1.ok).toBe(true);
    if (claim1.ok) {
      expect(claim1.usedDb).toBe(true);
    }

    // While lease is active (t0 + 2s), concurrent claim is blocked with 409 PLAN_COMMIT_IN_PROGRESS
    const concurrentClaim = await claimMutationPlanForExecution({
      pool: healthyPool,
      secret: baseConfig.csrfSecret,
      planToken: persisted.planToken,
      actorUserId: aliceId,
      nowMs: t0 + 2_000,
    });
    expect(concurrentClaim).toMatchObject({
      ok: false,
      status: 409,
      code: 'PLAN_COMMIT_IN_PROGRESS',
    });

    // After lease expires (t0 + 15s), querying status transitions 'executing' -> 'unverified' (never stuck in 'executing'!)
    const afterExpiryStatus = await getMutationPlanStatus({
      pool: healthyPool,
      planId: persisted.planId,
      actorUserId: aliceId,
      nowMs: t0 + 15_000,
    });
    expect(afterExpiryStatus.ok).toBe(true);
    if (afterExpiryStatus.ok) {
      expect(afterExpiryStatus.plan.status).toBe('unverified');
    }

    // 4. Upstream commit network timeout marks plan 'unverified' (NOT 'failed'), and subsequent retry records persisted receipt!
    let upstreamAttempt = 0;
    const fetchImpl = vi.fn(async () => {
      upstreamAttempt += 1;
      if (upstreamAttempt === 1) {
        throw new Error('Upstream socket hang up');
      }
      return new Response(
        JSON.stringify({
          ok: true,
          executionStatus: 'succeeded',
          summary: '案卷 DOS-01 已完成归档封存（幂等回执核实）',
          clientActions: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const instance = buildPlatformApiApp({
      pool: healthyPool,
      config: archiveConfig,
      logger: false,
      fetchImpl,
    });
    try {
      const timeoutCommit = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/internal/ai-tools/commit',
        headers: { Authorization: `Bearer ${archiveConfig.aiInternalToken}` },
        payload: { actorUserId: aliceId, planToken: persisted.planToken },
      });
      expect(timeoutCommit.statusCode).toBe(200);
      expect(timeoutCommit.json()).toMatchObject({
        ok: false,
        planId: persisted.planId,
        executionStatus: 'unverified',
      });

      const statusCheck1 = await instance.app.inject({
        method: 'GET',
        url: `/api/v1/internal/ai-tools/plans/${persisted.planId}?actorUserId=${aliceId}`,
        headers: { Authorization: `Bearer ${archiveConfig.aiInternalToken}` },
      });
      expect(statusCheck1.statusCode).toBe(200);
      expect(statusCheck1.json()).toMatchObject({
        planId: persisted.planId,
        status: 'unverified',
      });

      // Retry after inspecting receipt -> succeeds and persists receipt
      const retryCommit = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/internal/ai-tools/commit',
        headers: { Authorization: `Bearer ${archiveConfig.aiInternalToken}` },
        payload: { actorUserId: aliceId, planToken: persisted.planToken },
      });
      expect(retryCommit.statusCode).toBe(200);
      expect(retryCommit.json()).toMatchObject({
        ok: true,
        planId: persisted.planId,
        executionStatus: 'succeeded',
      });

      const statusCheck2 = await instance.app.inject({
        method: 'GET',
        url: `/api/v1/internal/ai-tools/plans/${persisted.planId}?actorUserId=${aliceId}`,
        headers: { Authorization: `Bearer ${archiveConfig.aiInternalToken}` },
      });
      expect(statusCheck2.json().receipt).toMatchObject({
        ok: true,
        status: 'succeeded',
      });
    } finally {
      await instance.close();
    }
  });
});
