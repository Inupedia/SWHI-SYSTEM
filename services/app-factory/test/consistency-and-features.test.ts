import { mkdtemp, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Pool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { verifyReleaseBundleHealth } from '../gateway/src/health.js';
import { cancelJob } from '../src/jobs/cancel.js';
import { loadEffectiveRequirementForJob } from '../src/domain/spec.js';
import { readBudgetSettings } from '../src/budget/settings.js';
import {
  processPublishOperation,
  reconcilePendingOperations,
} from '../src/release/operations.js';
import { registerPrototypePreview } from '../src/preview/service.js';
import { handleRunnerCompletion } from '../src/jobs/completion.js';
import { hashDirectory } from '../src/artifacts/store.js';
import { sha256Hex } from '../src/auth/crypto.js';
import { sha256Text } from '../src/domain/hashes.js';
import type { AppFactoryConfig } from '../src/config/env.js';
import type { AuthenticatedFactorySession } from '../src/auth/session.js';
import type { PlatformAuthClient } from '../src/auth/platform-client.js';

function makeConfig(root: string): AppFactoryConfig {
  return {
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 3004,
    logLevel: 'silent',
    databaseUrl: 'postgresql://test:test@127.0.0.1:5432/test',
    platformApiInternalUrl: 'http://127.0.0.1:3001',
    appId: 'factory.workspace',
    serviceId: 'factory.workspace',
    serviceSecret: 'a'.repeat(40),
    audienceOrigin: 'http://127.0.0.1:3085',
    sessionCookieName: 'swhi_factory_session',
    trustedOrigins: ['http://127.0.0.1:3085'],
    csrfSecret: 'b'.repeat(40),
    enabled: true,
    publicOrigin: 'http://127.0.0.1:3085',
    publicHost: '127.0.0.1',
    systemOrigin: 'http://127.0.0.1:3080',
    originScheme: 'http',
    gatewayInternalHost: null,
    officialPortBase: 3110,
    officialPortCount: 100,
    previewPortBase: 3210,
    previewPortCount: 10,
    artifactRoot: path.join(root, 'artifacts'),
    workspaceRoot: path.join(root, 'workspaces'),
    dshHomeRoot: path.join(root, 'dsh-home'),
    templateRoot: path.join(root, 'template'),
    distributionRoot: path.join(root, 'distribution'),
    skillsRoot: path.join(root, 'skills'),
    hiddenTestRoot: path.join(root, 'hidden-tests'),
    gatewayRegistryPath: path.join(root, 'gateway', 'registry.json'),
    gatewayTicketSecret: 'c'.repeat(40),
    runnerUrl: 'http://127.0.0.1:3010',
    runnerToken: 'd'.repeat(40),
    callbackBaseUrl: 'http://127.0.0.1:3004',
    internalToken: 'e'.repeat(40),
    publisherServiceId: 'factory.publisher',
    publisherSecret: 'f'.repeat(40),
    maxConcurrentJobs: 2,
    maxActiveSubagents: 3,
    maxModelCalls: 150,
    maxTokens: 4_000_000,
    softTokens: 2_500_000,
    deadlineMinutes: 30,
    modelProvider: 'deepseek-official',
    model: 'deepseek-chat',
    visualModel: 'deepseek-chat',
    allowedModelOrigins: [],
    previewTtlMinutes: 120,
    requirementsPerDay: 20,
  };
}

const TEST_SESSION: AuthenticatedFactorySession = {
  id: 'sess-1',
  platformBusinessSessionId: 'bs-1',
  user: { id: 'user-1', login: 'alice', displayName: 'Alice', roles: ['platform_admin'] },
  grantedCapabilities: [],
  expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  csrfToken: 'csrf-token',
};

describe('Gateway deep bundle health check', () => {
  it('verifies index.html AND all referenced local JS/CSS bundles, rejecting missing, empty, or traversal assets', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'swhi-gw-health-'));
    try {
      await mkdir(path.join(dir, 'assets'), { recursive: true });
      await writeFile(
        path.join(dir, 'index.html'),
        '<!doctype html><html><head><link rel="stylesheet" href="./assets/app.css"></head><body><div id="root"></div><script type="module" src="/__gw/app/assets/main.js"></script></body></html>',
        'utf8'
      );
      await writeFile(path.join(dir, 'assets/app.css'), 'body { margin: 0; }\n', 'utf8');
      await writeFile(path.join(dir, 'assets/main.js'), 'console.log("app boot");\n', 'utf8');

      const healthy = await verifyReleaseBundleHealth(dir);
      expect(healthy.ok).toBe(true);
      expect(healthy.jsAssetCount).toBe(1);
      expect(healthy.cssAssetCount).toBe(1);
      expect(healthy.missingAssets).toEqual([]);

      // Empty JS bundle must fail!
      await writeFile(path.join(dir, 'assets/main.js'), '', 'utf8');
      const emptyJs = await verifyReleaseBundleHealth(dir);
      expect(emptyJs.ok).toBe(false);
      expect(emptyJs.missingAssets).toContain('assets/main.js');

      // Missing CSS bundle must fail!
      await writeFile(path.join(dir, 'assets/main.js'), 'console.log("ok");\n', 'utf8');
      await rm(path.join(dir, 'assets/app.css'));
      const missingCss = await verifyReleaseBundleHealth(dir);
      expect(missingCss.ok).toBe(false);
      expect(missingCss.missingAssets).toContain('assets/app.css');

      // Path traversal must fail!
      await writeFile(
        path.join(dir, 'index.html'),
        '<!doctype html><html><body><script src="../../outside.js"></script></body></html>',
        'utf8'
      );
      const traversal = await verifyReleaseBundleHealth(dir);
      expect(traversal.ok).toBe(false);
      expect(traversal.missingAssets).toContain('../../outside.js');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('cancelJob transactional race control', () => {
  it('returns true terminal status without duplicating events or signalling runner when already succeeded', async () => {
    const queries: string[] = [];
    const client = {
      query: vi.fn(async (sql: string) => {
        queries.push(sql);
        if (sql.includes('SELECT id, owner_user_id, status')) {
          return {
            rows: [{
              id: '11111111-1111-4111-8111-111111111111',
              owner_user_id: 'user-1',
              status: 'succeeded',
              stage: 'ship',
              cancel_requested_at: null,
            }],
          };
        }
        return { rows: [], rowCount: 1 };
      }),
      release: vi.fn(),
    } as unknown as PoolClient;
    const pool = { connect: vi.fn(async () => client) } as unknown as Pool;
    const runner = { cancel: vi.fn(async () => true) } as never;

    const res = await cancelJob(pool, makeConfig(os.tmpdir()), runner, TEST_SESSION, '11111111-1111-4111-8111-111111111111');
    expect(res).toEqual({
      jobId: '11111111-1111-4111-8111-111111111111',
      status: 'succeeded',
      operationState: 'stopped',
    });
    expect(queries.some((sql) => sql.includes('FOR UPDATE'))).toBe(true);
    expect(queries.some((sql) => sql.includes('INSERT INTO factory_job_events'))).toBe(false);
    expect((runner as { cancel: ReturnType<typeof vi.fn> }).cancel).not.toHaveBeenCalled();
  });

  it('transitions running -> cancelling atomically and signals runner after commit', async () => {
    const events: string[] = [];
    const client = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('SELECT id, owner_user_id, status')) {
          return {
            rows: [{
              id: '11111111-1111-4111-8111-111111111111',
              owner_user_id: 'user-1',
              status: 'running',
              stage: 'build',
              cancel_requested_at: null,
            }],
          };
        }
        if (sql.includes('INSERT INTO factory_job_events')) {
          events.push('event');
          return { rows: [{ seq: 2, at: new Date() }], rowCount: 1 };
        }
        return { rows: [], rowCount: 1 };
      }),
      release: vi.fn(),
    } as unknown as PoolClient;
    const pool = { connect: vi.fn(async () => client) } as unknown as Pool;
    const runner = { cancel: vi.fn(async () => true) } as never;

    const res = await cancelJob(pool, makeConfig(os.tmpdir()), runner, TEST_SESSION, '11111111-1111-4111-8111-111111111111');
    expect(res).toEqual({
      jobId: '11111111-1111-4111-8111-111111111111',
      status: 'cancelling',
      operationState: 'draining',
    });
    expect(events).toHaveLength(1);
    expect((runner as { cancel: ReturnType<typeof vi.fn> }).cancel).toHaveBeenCalledWith(
      '11111111-1111-4111-8111-111111111111'
    );
  });
});

describe('multi-round refinement specification & lineage', () => {
  it('walks multi-round version ancestry chronologically and produces distinct requirementSha256 from v1', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'swhi-spec-'));
    try {
      const config = makeConfig(root);
      const pool = {
        query: vi.fn(async (sql: string, params?: unknown[]) => {
          if (sql.includes('FROM factory_versions v')) {
            const versionId = params?.[0];
            if (versionId === 'v2-id') {
              return {
                rows: [{
                  version: '0.1.1',
                  feedback: '增加暗色模式切换',
                  base_version_id: 'v1-id',
                  job_id: 'job-2',
                }],
              };
            }
            if (versionId === 'v1-id') {
              return {
                rows: [{
                  version: '0.1.0',
                  feedback: null,
                  base_version_id: null,
                  job_id: 'job-1',
                }],
              };
            }
          }
          if (sql.includes("kind = 'acceptance_criteria'")) {
            return { rows: [{ relative_path: 'jobs/job-2/design/frozen-acceptance-criteria.json' }] };
          }
          return { rows: [] };
        }),
      } as unknown as Pool;

      const ctx = await loadEffectiveRequirementForJob(pool, config, {
        kind: 'refine',
        requirement: '创建一个个人任务清单',
        feedback: '增加 CSV 导出并支持本地刷新持久化',
        base_version_id: 'v2-id',
      });

      expect(ctx.priorRefinements).toEqual([{ version: '0.1.1', feedback: '增加暗色模式切换' }]);
      expect(ctx.effectiveRequirement).toContain('创建一个个人任务清单');
      expect(ctx.effectiveRequirement).toContain('[v0.1.1] 增加暗色模式切换');
      expect(ctx.effectiveRequirement).toContain('增加 CSV 导出并支持本地刷新持久化');
      expect(ctx.requirementSha256).not.toBe(sha256Text('创建一个个人任务清单'));
      expect(ctx.baseAcceptanceCriteriaPath).toBe(
        path.join(config.artifactRoot, 'jobs', 'job-2', 'design', 'frozen-acceptance-criteria.json')
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe('cross-DB release compensation and startup reconciliation', () => {
  const validManifest = {
    schemaVersion: 1,
    id: 'factory.generated.demo01',
    version: '0.1.0',
    name: '演示工具',
    description: '演示',
    aliases: [],
    icon: 'icon:tools',
    category: 'utilities',
    trustMode: 'trusted_internal',
    entry: 'http://127.0.0.1:3110/__gw/app/',
    allowedOrigins: ['http://127.0.0.1:3110'],
    defaultRoute: '/',
    window: {
      defaultMode: 'normal',
      defaultWidth: 960,
      defaultHeight: 680,
      minWidth: 400,
      minHeight: 360,
      singleton: true,
      resizable: true,
      maximizable: true,
    },
    sandbox: { allowSameOrigin: true, allowForms: true },
    appearance: { support: 'full', tokenVersion: 1, supportedModes: ['light', 'dark'], supportsDensity: true },
    capabilities: ['theme:read', 'window:title'],
    widgets: [],
    sdkVersion: { min: 1, max: 1 },
  };

  it('compensates Platform API via unpublishApp when local Factory DB commit fails after publishApp succeeds', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'swhi-rel-comp-'));
    try {
      const config = makeConfig(root);
      const opUpdates: Array<{ status: string; message: string }> = [];
      const platform: PlatformAuthClient = {
        redeemLaunchTicket: vi.fn(),
        checkBusinessSessionStatus: vi.fn(),
        publishApp: vi.fn(async () => ({ revision: 1, created: true })),
        unpublishApp: vi.fn(async () => ({ revision: 2 })),
      };
      const failingClient = {
        query: vi.fn(async (sql: string) => {
          if (sql.includes('UPDATE factory_creations')) {
            throw new Error('simulated local pg write failure');
          }
          return { rows: [{ installed_version_id: null }], rowCount: 1 };
        }),
        release: vi.fn(),
      } as unknown as PoolClient;
      const pool = {
        query: vi.fn(async (sql: string, params?: unknown[]) => {
          if (sql.includes('UPDATE factory_operations')) {
            opUpdates.push({ status: String(params?.[1]), message: String(params?.[2]) });
          }
          return { rows: [], rowCount: 1 };
        }),
        connect: vi.fn(async () => failingClient),
      } as unknown as Pool;

      await processPublishOperation(
        {
          pool,
          config,
          platform,
          healthChecker: async () => ({ ok: true, detail: 'ok' }),
        },
        'op-fail-local-01',
        TEST_SESSION,
        {
          id: 'creation-1',
          owner_user_id: 'user-1',
          owner_login: 'alice',
          app_id: 'factory.generated.demo01',
          title: '演示工具',
          state: 'active',
          installed_version_id: null,
          catalog_revision: 0,
        },
        {
          id: 'version-1',
          creation_id: 'creation-1',
          app_id: 'factory.generated.demo01',
          version: '0.1.0',
          status: 'approved',
          manifest: validManifest,
          official_origin: 'http://127.0.0.1:3110',
          artifact_sha256: 'a'.repeat(64),
          gates: { design: 'pass', build: 'pass', ship: 'pass' },
          reports: {},
        },
        'install'
      );

      expect(platform.publishApp).toHaveBeenCalledTimes(1);
      expect(platform.unpublishApp).toHaveBeenCalledWith({
        appId: 'factory.generated.demo01',
        userId: 'user-1',
        expectedRevision: 1,
        operationId: 'op-fail-local-01:compensate',
      });
      expect(opUpdates.at(-1)).toMatchObject({
        status: 'failed',
        message: '本地状态写入失败，已自动回滚平台目录变更',
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('compensates both Platform API and Factory DB when post-activation health check fails', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'swhi-rel-post-'));
    try {
      const config = makeConfig(root);
      await mkdir(path.dirname(config.gatewayRegistryPath), { recursive: true });
      const opUpdates: Array<{ status: string; message: string }> = [];
      let healthCalls = 0;
      const platform: PlatformAuthClient = {
        redeemLaunchTicket: vi.fn(),
        checkBusinessSessionStatus: vi.fn(),
        publishApp: vi.fn(async () => ({ revision: 1, created: true })),
        unpublishApp: vi.fn(async () => ({ revision: 2 })),
      };
      const txClient = {
        query: vi.fn(async () => ({ rows: [{ installed_version_id: null }], rowCount: 1 })),
        release: vi.fn(),
      } as unknown as PoolClient;
      const pool = {
        query: vi.fn(async (sql: string, params?: unknown[]) => {
          if (sql.includes('UPDATE factory_operations')) {
            opUpdates.push({ status: String(params?.[1]), message: String(params?.[2]) });
          }
          return { rows: [], rowCount: 1 };
        }),
        connect: vi.fn(async () => txClient),
      } as unknown as Pool;

      await processPublishOperation(
        {
          pool,
          config,
          platform,
          healthChecker: async () => {
            healthCalls += 1;
            return healthCalls === 1
              ? { ok: true, detail: 'pre-check ok' }
              : { ok: false, detail: 'post-check failed' };
          },
        },
        'op-post-health-01',
        TEST_SESSION,
        {
          id: 'creation-1',
          owner_user_id: 'user-1',
          owner_login: 'alice',
          app_id: 'factory.generated.demo01',
          title: '演示工具',
          state: 'active',
          installed_version_id: null,
          catalog_revision: 0,
        },
        {
          id: 'version-1',
          creation_id: 'creation-1',
          app_id: 'factory.generated.demo01',
          version: '0.1.0',
          status: 'approved',
          manifest: validManifest,
          official_origin: 'http://127.0.0.1:3110',
          artifact_sha256: 'a'.repeat(64),
          gates: { design: 'pass', build: 'pass', ship: 'pass' },
          reports: {},
        },
        'install'
      );

      expect(healthCalls).toBe(2);
      expect(platform.unpublishApp).toHaveBeenCalledWith({
        appId: 'factory.generated.demo01',
        userId: 'user-1',
        expectedRevision: 1,
        operationId: 'op-post-health-01:compensate',
      });
      expect(opUpdates.at(-1)).toMatchObject({
        status: 'failed',
        message: '激活后健康检查失败，已自动回滚至上一健康版本',
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('reconciles stuck activating operations on startup: forward-completes committed ops and aborts uncommitted ops', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'swhi-reconcile-'));
    try {
      const config = makeConfig(root);
      await mkdir(path.dirname(config.gatewayRegistryPath), { recursive: true });
      const committedOps: string[] = [];
      const abortedOps: string[] = [];

      const txClient = {
        query: vi.fn(async (sql: string, params?: unknown[]) => {
          if (sql.includes("SET status = 'completed'")) {
            committedOps.push(String(params?.[0]));
          }
          return { rows: [{ installed_version_id: null }], rowCount: 1 };
        }),
        release: vi.fn(),
      } as unknown as PoolClient;
      const pool = {
        query: vi.fn(async (sql: string, params?: unknown[]) => {
          if (sql.includes('FROM factory_operations o')) {
            return {
              rows: [
                {
                  id: 'op-committed-1',
                  creation_id: 'c-1',
                  kind: 'install',
                  status: 'activating',
                  version_id: 'v-1',
                  app_id: 'factory.generated.app1',
                  installed_version_id: null,
                },
                {
                  id: 'op-aborted-2',
                  creation_id: 'c-2',
                  kind: 'install',
                  status: 'activating',
                  version_id: 'v-2',
                  app_id: 'factory.generated.app2',
                  installed_version_id: null,
                },
              ],
            };
          }
          if (sql.includes('UPDATE factory_operations') && params?.[1] === 'failed') {
            abortedOps.push(String(params?.[0]));
          }
          return { rows: [], rowCount: 0 };
        }),
        connect: vi.fn(async () => txClient),
      } as unknown as Pool;

      const platform: PlatformAuthClient = {
        redeemLaunchTicket: vi.fn(),
        checkBusinessSessionStatus: vi.fn(),
        publishApp: vi.fn(),
        unpublishApp: vi.fn(),
        getPublishOperation: vi.fn(async (opId: string) => {
          if (opId === 'op-committed-1') {
            return {
              found: true,
              operation: {
                operationId: opId,
                action: 'publish',
                appId: 'factory.generated.app1',
                userId: 'user-1',
                revision: 2,
              },
              app: { appId: 'factory.generated.app1', enabled: true, revision: 2 },
            };
          }
          return { found: false, operation: null, app: null };
        }),
      };

      const res = await reconcilePendingOperations({ pool, config, platform }, 0);
      expect(res).toEqual({ checked: 2, completed: 1, aborted: 1, skipped: 0 });
      expect(committedOps).toEqual(['op-committed-1']);
      expect(abortedOps).toEqual(['op-aborted-2']);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe('completion cancel race, prototype preview isolation, and budget policy fallback', () => {
  it('settles as cancelled (never succeeded) when job flips to cancelling before completion row lock', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'swhi-comp-race-'));
    try {
      const config = makeConfig(root);
      await mkdir(config.templateRoot, { recursive: true });
      await writeFile(path.join(config.templateRoot, 'package.json'), '{"name":"tpl"}\n', 'utf8');

      const jobId = '11111111-1111-4111-8111-111111111111';
      const token = 't'.repeat(32);
      const tokenHash = sha256Hex(token);
      let recordedJobStatus = '';

      const txClient = {
        query: vi.fn(async (sql: string, params?: unknown[]) => {
          if (sql.includes('SELECT status, stage, runner_token_hash FROM factory_jobs')) {
            // Concurrent cancel flipped status from running -> cancelling before lock!
            return { rows: [{ status: 'cancelling', stage: 'ship', runner_token_hash: tokenHash }] };
          }
          if (sql.includes('INSERT INTO factory_versions')) {
            return { rows: [{ id: 'ver-1' }] };
          }
          if (sql.includes('UPDATE factory_jobs SET status = $2')) {
            recordedJobStatus = String(params?.[1]);
            return { rows: [], rowCount: 1 };
          }
          if (sql.includes('INSERT INTO factory_job_events')) {
            return { rows: [{ seq: 9, at: new Date() }], rowCount: 1 };
          }
          return { rows: [], rowCount: 1 };
        }),
        release: vi.fn(),
      } as unknown as PoolClient;

      const pool = {
        query: vi.fn(async (sql: string) => {
          if (sql.includes('FROM factory_jobs WHERE id = $1')) {
            return {
              rows: [{
                id: jobId,
                creation_id: '22222222-2222-4222-8222-222222222222',
                owner_user_id: 'user-1',
                kind: 'create',
                app_id: 'factory.generated.calc',
                version: '0.1.0',
                attempt: 1,
                stage: 'ship',
                lease_epoch: 1,
                requirement: '计算器',
                feedback: null,
                base_version_id: null,
                budget: null,
                status: 'running', // Was still running when completion began!
                runner_token_hash: tokenHash,
                artifact_dir: path.join(config.artifactRoot, 'jobs', jobId),
                created_at: new Date(),
              }],
            };
          }
          if (sql.includes('FROM factory_creations WHERE id = $1')) {
            return {
              rows: [{
                id: '22222222-2222-4222-8222-222222222222',
                app_id: 'factory.generated.calc',
                title: '计算器',
                state: 'active',
                installed_version_id: null,
              }],
            };
          }
          if (sql.includes('FROM factory_origins')) {
            return { rows: [{ official_origin: 'http://127.0.0.1:3110' }] };
          }
          return { rows: [] };
        }),
        connect: vi.fn(async () => txClient),
      } as unknown as Pool;

      const res = await handleRunnerCompletion(
        { pool, config },
        {
          jobId,
          token,
          completion: {
            jobId,
            status: 'succeeded',
            stages: [],
            artifacts: [],
            release: null,
            build: null,
            manifest: null,
            usage: { modelCalls: 5, inputTokens: 100, outputTokens: 50, subagents: 0 },
            error: null,
          },
        }
      );

      expect(res).toEqual({ accepted: true, status: 'cancelled' });
      expect(recordedJobStatus).toBe('cancelled');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects prototype preview paths outside the job directory and accepts verified Design prototypes as candidate', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'swhi-proto-'));
    try {
      const config = makeConfig(root);
      const jobId = '11111111-1111-4111-8111-111111111111';
      const jobToken = 'k'.repeat(32);
      const tokenHash = sha256Hex(jobToken);

      const protoDir = path.join(config.artifactRoot, 'jobs', jobId, 'prototype-dist');
      await mkdir(protoDir, { recursive: true });
      await mkdir(path.dirname(config.gatewayRegistryPath), { recursive: true });
      await writeFile(path.join(protoDir, 'index.html'), '<!doctype html><html><body><div id="root"></div></body></html>', 'utf8');
      const digest = await hashDirectory(protoDir);

      let insertedVersionStatus = '';
      const txClient = {
        query: vi.fn(async (sql: string) => {
          if (sql.includes('SELECT status, runner_token_hash FROM factory_jobs')) {
            return { rows: [{ status: 'running', runner_token_hash: tokenHash }] };
          }
          if (sql.includes('INSERT INTO factory_versions')) {
            insertedVersionStatus = sql.includes("'candidate'") ? 'candidate' : 'other';
            return { rows: [{ id: '33333333-3333-4333-8333-333333333333' }] };
          }
          if (sql.includes('SELECT port FROM factory_previews')) {
            return { rows: [] };
          }
          if (sql.includes('INSERT INTO factory_job_events')) {
            return { rows: [{ seq: 3, at: new Date() }], rowCount: 1 };
          }
          return { rows: [], rowCount: 1 };
        }),
        release: vi.fn(),
      } as unknown as PoolClient;

      const pool = {
        query: vi.fn(async (sql: string) => {
          if (sql.includes('FROM factory_jobs WHERE id = $1')) {
            return {
              rows: [{
                id: jobId,
                creation_id: '22222222-2222-4222-8222-222222222222',
                owner_user_id: 'user-1',
                app_id: 'factory.generated.calc',
                version: '0.1.0',
                status: 'running',
                runner_token_hash: tokenHash,
              }],
            };
          }
          if (sql.includes('FROM factory_origins')) {
            return { rows: [{ official_origin: 'http://127.0.0.1:3110' }] };
          }
          return { rows: [] };
        }),
        connect: vi.fn(async () => txClient),
      } as unknown as Pool;

      // Cross-job path must be rejected!
      await expect(
        registerPrototypePreview(pool, config, {
          jobId,
          jobToken,
          relativePath: 'jobs/other-job/prototype-dist',
          sha256: digest,
        })
      ).rejects.toThrow(/escapes job artifact directory/);

      // Valid prototype registers as candidate (never approved) and writes preview bundle
      const preview = await registerPrototypePreview(pool, config, {
        jobId,
        jobToken,
        relativePath: `jobs/${jobId}/prototype-dist`,
        sha256: digest,
        title: '个人任务清单',
      });
      expect(preview.status).toBe('ready');
      expect(preview.stage).toBe('prototype');
      expect(insertedVersionStatus).toBe('candidate');
      const copied = await stat(path.join(config.artifactRoot, 'previews', preview.previewId, 'index.html'));
      expect(copied.isFile()).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('falls back cleanly to env budget defaults when factory_budget_settings table is not yet migrated', async () => {
    const config = makeConfig(os.tmpdir());
    const pool = {
      query: vi.fn(async () => {
        throw Object.assign(new Error('relation does not exist'), { code: '42P01' });
      }),
    } as unknown as Pool;

    const settings = await readBudgetSettings(pool, config);
    expect(settings.source).toBe('env');
    expect(settings.policy.maxModelCalls).toBe(150);
    expect(settings.policy.maxTokens).toBe(4_000_000);
    expect(settings.policy.softTokens).toBe(2_500_000);
    expect(settings.policy.deadlineMinutes).toBe(30);
  });
});
