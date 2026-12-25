import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import type { Pool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { AiInternalClientError, type AiInternalClient } from '@swhi/service-kit';
import { fetchEffectiveFactoryBudgetPolicy } from '../src/ai/policy-helper.js';
import { isAdmin, type AuthenticatedFactorySession } from '../src/auth/session.js';
import type { AppFactoryConfig } from '../src/config/env.js';
import { titleFromRequirement } from '../src/domain/ids.js';
import { claimAndStartJob } from '../src/jobs/dispatch.js';
import type { RunnerClient } from '../src/runner/client.js';

function makeTestFactoryConfig(root: string): AppFactoryConfig {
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
    aiApiInternalUrl: 'http://127.0.0.1:3006',
    aiInternalToken: 'e'.repeat(40),
    publisherServiceId: 'factory.publisher',
    publisherSecret: 'f'.repeat(40),
    maxConcurrentJobs: 2,
    maxActiveSubagents: 3,
    maxModelCalls: 150,
    maxTokens: 4_000_000,
    softTokens: 2_500_000,
    deadlineMinutes: 30,
    previewTtlMinutes: 120,
    requirementsPerDay: 20,
  };
}

describe('centralized AI lease proxy dispatch & policy integration', () => {
  it('fetches effective task budget policy from AI Center and falls back cleanly to env caps', async () => {
    const config = makeTestFactoryConfig(os.tmpdir());
    const aiClient = {
      getStatus: vi.fn(async () => ({
        callerAppId: 'factory.workspace',
        configured: true,
        appEnabled: true,
        supportsVision: true,
        supportsReasoning: true,
        provider: 'deepseek' as const,
        providerLabel: 'DeepSeek',
        defaultModel: 'deepseek-chat',
        policy: {
          maxModelCalls: 240,
          maxTokens: 6_000_000,
          softTokens: 3_600_000,
          deadlineMinutes: 45,
          onBudgetExceeded: 'pause_for_approval' as const,
        },
        dailyTokensUsed: 1200,
        dailyTokenLimit: 0,
      })),
    } as unknown as AiInternalClient;

    const fromAi = await fetchEffectiveFactoryBudgetPolicy(aiClient, config);
    expect(fromAi.source).toBe('ai-policy');
    expect(fromAi.policy.maxModelCalls).toBe(240);
    expect(fromAi.policy.maxTokens).toBe(6_000_000);

    const unreachableAi = {
      getStatus: vi.fn(async () => {
        throw new AiInternalClientError({
          statusCode: 503,
          code: 'AI_UPSTREAM_UNAVAILABLE',
          message: 'offline',
        });
      }),
    } as unknown as AiInternalClient;
    const fallback = await fetchEffectiveFactoryBudgetPolicy(unreachableAi, config);
    expect(fallback.source).toBe('env');
    expect(fallback.policy.maxModelCalls).toBe(150);
  });

  it('mints a scoped AI lease token and passes proxyBaseUrl (never raw upstream API keys) to Runner', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'swhi-factory-lease-'));
    try {
      const config = makeTestFactoryConfig(root);
      await mkdir(config.templateRoot, { recursive: true });
      await writeFile(path.join(config.templateRoot, 'package.json'), '{"name":"tpl"}\n', 'utf8');

      const jobId = '11111111-1111-4111-8111-111111111111';
      const creationId = '22222222-2222-4222-8222-222222222222';
      const jobRow = {
        id: jobId,
        creation_id: creationId,
        owner_user_id: '33333333-3333-4333-8333-333333333333',
        owner_login: 'engineer',
        kind: 'create' as const,
        attempt: 1,
        requirement: '创建一个施工进度看板',
        feedback: null,
        base_version_id: null,
        app_id: 'gen.progress-board',
        version: '0.1.0',
        stage: 'design' as const,
        lease_epoch: 0,
        usage: { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        budget: {
          maxModelCalls: 150,
          maxTokens: 4_000_000,
          maxSubagents: 3,
          deadlineAt: new Date(Date.now() + 30 * 60_000).toISOString(),
          softTokens: 2_500_000,
          onBudgetExceeded: 'pause_for_approval' as const,
        },
        workspace_path: path.join(config.workspaceRoot, jobId),
        dsh_home: path.join(config.dshHomeRoot, jobId),
        artifact_dir: path.join(config.artifactRoot, 'jobs', jobId),
      };

      const txClient = {
        query: vi.fn(async (sql: string) => {
          if (sql.includes('INSERT INTO factory_job_events')) {
            return { rows: [{ seq: 1, at: new Date() }] };
          }
          if (sql.includes("count(*)::int AS count FROM factory_jobs")) return { rows: [{ count: 0 }] };
          if (sql.includes("WHERE j.status = 'queued'")) return { rows: [jobRow] };
          if (sql.includes('FROM factory_origins')) return { rows: [{ official_origin: 'http://127.0.0.1:3110' }] };
          if (sql.includes('FROM factory_previews')) return { rows: [] };
          return { rows: [], rowCount: 1 };
        }),
        release: vi.fn(),
      } as unknown as PoolClient;

      let recordedLeaseId: string | null = null;
      const pool = {
        connect: vi.fn(async () => txClient),
        query: vi.fn(async (sql: string, params?: unknown[]) => {
          if (sql.includes("'{aiLeaseId}'")) {
            recordedLeaseId = String(params?.[1] ?? '');
          }
          return { rows: [], rowCount: 1 };
        }),
      } as unknown as Pool;

      const runnerStart = vi.fn(async () => {});
      const runner: RunnerClient = {
        start: runnerStart,
        cancel: vi.fn(async () => true),
        status: vi.fn(async () => 'idle' as const),
        health: vi.fn(async () => ({ status: 'ok' as const, activeJobId: null })),
      };

      const leaseToken = 'swhi_lease_99887766554433221100aabbccddeeff00112233';
      const aiClient = {
        createLease: vi.fn(async () => ({
          leaseId: '44444444-4444-4444-8444-444444444444',
          callerAppId: 'factory.workspace',
          externalRef: `factory:job:${jobId}:epoch:1`,
          leaseToken,
          proxyBaseUrl: 'http://ai-api:3006/api/v1/internal/ai/proxy/v1',
          connectionId: 'ai:deepseek:api.deepseek.com',
          provider: 'deepseek' as const,
          model: 'deepseek-chat',
          visualModel: 'qwen3-vl-plus',
          reasoningModel: 'deepseek-reasoner',
          supportsVision: true,
          budget: {
            maxModelCalls: 150,
            maxTokens: 4_000_000,
            softTokens: 2_500_000,
            deadlineMinutes: 30,
            onBudgetExceeded: 'pause_for_approval' as const,
          },
          usage: { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 },
          expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
        })),
        completeLease: vi.fn(async () => {}),
      } as unknown as AiInternalClient;

      const started = await claimAndStartJob({ pool, config, runner, aiClient });
      expect(started).toBe(jobId);
      expect(recordedLeaseId).toBe('44444444-4444-4444-8444-444444444444');
      expect(runnerStart).toHaveBeenCalledTimes(1);
      const passedConnection = runnerStart.mock.calls[0]?.[3];
      expect(passedConnection).toEqual({
        connectionId: 'ai:deepseek:api.deepseek.com',
        baseUrl: 'http://ai-api:3006/api/v1/internal/ai/proxy/v1',
        model: 'deepseek-chat',
        visualModel: 'qwen3-vl-plus',
        reasoningModel: 'deepseek-reasoner',
        apiKey: leaseToken,
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe('creation title derivation & admin role check', () => {
  it('strips polite conversational prefixes cleanly', () => {
    expect(titleFromRequirement('请帮我创建一个20关卡的马里奥游戏。')).toBe('20关卡的马里奥游戏');
    expect(titleFromRequirement('帮我做一个工程物资台账应用！')).toBe('工程物资台账应用');
    expect(titleFromRequirement('Please create a 20-level Mario game!')).toBe('20-level Mario game');
  });

  it('recognizes both platform_admin and admin roles in isAdmin()', () => {
    const makeSession = (roles: string[]): AuthenticatedFactorySession => ({
      id: 'sess-1',
      platformBusinessSessionId: 'bs-1',
      user: { id: 'u-1', login: 'admin', displayName: 'Admin', roles },
      grantedCapabilities: [],
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      csrfToken: 'csrf',
    });
    expect(isAdmin(makeSession(['platform_admin']))).toBe(true);
    expect(isAdmin(makeSession(['admin']))).toBe(true);
    expect(isAdmin(makeSession(['member']))).toBe(false);
  });
});

describe('workspace verifier Canvas 2D & interactive game support', () => {
  it('allows Canvas 2D color palettes in pure .ts modules and supports wait/holdKey/expectAttribute', async () => {
    const workspace = await mkdtemp(path.join(os.tmpdir(), 'swhi-mario-verify-'));
    const jobId = '11111111-1111-4111-8111-111111111111';
    const requirementSha256 = 'b'.repeat(64);
    const verifier = path.resolve(
      import.meta.dirname,
      '../engineering/templates/app-template/.factory/verify.mjs'
    );
    try {
      await mkdir(path.join(workspace, '.factory'), { recursive: true });
      await mkdir(path.join(workspace, 'src/game'), { recursive: true });
      await mkdir(path.join(workspace, 'vendor/@swhi/system-ui/src'), { recursive: true });
      await writeFile(
        path.join(workspace, '.factory/job-context.json'),
        JSON.stringify({ jobId, requirementSha256 }),
        'utf8'
      );
      await writeFile(
        path.join(workspace, '.factory/plan.md'),
        `# Mario 20 Levels Plan\nREQ-01 covers 20-level Mario movement, jumping, and level switching with acceptance criteria. ${'Pure engine in src/game/engine.ts and Canvas 2D renderer in src/game/renderer.ts. '.repeat(8)}`,
        'utf8'
      );
      await writeFile(
        path.join(workspace, '.factory/design-decisions.md'),
        `# Decisions\n${'Responsive canvas with aspect-video inside bg-background shell, semantic HUD, keyboard arrows without blocking Tab. '.repeat(4)}`,
        'utf8'
      );
      await writeFile(
        path.join(workspace, '.factory/acceptance-criteria.json'),
        JSON.stringify({
          schemaVersion: 2,
          jobId,
          requirementSha256,
          criteria: [
            {
              id: 'GAME-01',
              statement: 'Player moves and enters playing state on Level 1',
              requirementRefs: ['REQ-01'],
              severity: 'blocker',
              verification: {
                kind: 'browser',
                steps: [
                  { action: 'click', target: { by: 'role', role: 'button', name: '开始' } },
                  { action: 'holdKey', target: { by: 'testId', value: 'game-canvas' }, value: 'ArrowRight', durationMs: 250 },
                  { action: 'wait', durationMs: 150 },
                  {
                    action: 'expectAttribute',
                    target: { by: 'testId', value: 'game-canvas' },
                    attribute: 'data-game-state',
                    value: 'playing',
                    match: 'exact',
                  },
                ],
              },
            },
          ],
        }),
        'utf8'
      );
      await writeFile(
        path.join(workspace, 'vendor/@swhi/system-ui/src/index.ts'),
        "export { Button } from './ui/button';\n",
        'utf8'
      );
      await writeFile(
        path.join(workspace, 'src/index.css'),
        '@import "@swhi/system-ui/theme.css";\n',
        'utf8'
      );
      await writeFile(
        path.join(workspace, 'src/game/renderer.ts'),
        "export const MARIO_PALETTE = { sky: '#5c94fc', brick: '#c84c0c', coin: 'rgba(255, 215, 0, 0.95)' };\n",
        'utf8'
      );
      await writeFile(
        path.join(workspace, 'src/App.tsx'),
        [
          "import { Button } from '@swhi/system-ui';",
          "export function App() {",
          "  useWorkspaceSession({ appTitle: '马里奥 20 关' });",
          '  return (<main className="min-h-screen bg-background text-foreground text-body">',
          '    <h1 className="text-page-title">马里奥 20 关</h1>',
          '    <canvas data-testid="game-canvas" data-game-state="playing" className="block w-full max-w-full aspect-video" />',
          '    <Button>开始</Button>',
          '  </main>);',
          '}',
        ].join('\n'),
        'utf8'
      );

      const passRun = spawnSync(process.execPath, [verifier, '--design'], {
        cwd: workspace,
        encoding: 'utf8',
      });
      expect(passRun.status, passRun.stdout + passRun.stderr).toBe(0);

      // Still rejects hardcoded color inside JSX UI style/className!
      await writeFile(
        path.join(workspace, 'src/App.tsx'),
        [
          "import { Button } from '@swhi/system-ui';",
          "export function App() {",
          "  useWorkspaceSession({ appTitle: '马里奥 20 关' });",
          '  return (<main className="min-h-screen bg-[#5c94fc] text-foreground text-body"><Button>开始</Button></main>);',
          '}',
        ].join('\n'),
        'utf8'
      );
      const failRun = spawnSync(process.execPath, [verifier, '--design'], {
        cwd: workspace,
        encoding: 'utf8',
      });
      expect(failRun.status).toBe(1);
      expect(failRun.stdout).toContain('hardcoded colour');
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
});
