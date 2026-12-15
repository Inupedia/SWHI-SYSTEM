import { afterEach, describe, expect, it, vi } from 'vitest';
import { SwhiApiError } from '@swhi/api-client';
import {
  createRefinement,
  deleteCreation,
  describeFactoryError,
  discoverProviderModels,
  FactoryApiError,
  fetchBudgetSettings,
  fetchCreation,
  fetchCreations,
  fetchFactorySession,
  getFactoryCsrfToken,
  newIdempotencyKey,
  renameCreation,
  saveBudgetSettings,
  setFactoryAuthIssueHandler,
  setFactoryCsrfToken,
  setFactoryReauthHandler,
} from '../api';
import {
  creationDisplayStatus,
  gateStatusLabel,
  isActiveJobStatus,
  jobFailureAdvice,
  jobStatusLabel,
  previewStatusLabel,
  versionStatusLabel,
} from '../features/creations/status';
import { parseFactoryRoute } from '../features/creations/routes';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('factoryApiClient CSRF & single-flight 401 reauth', () => {
  afterEach(() => {
    setFactoryCsrfToken(null);
    setFactoryReauthHandler(null);
    setFactoryAuthIssueHandler(null);
    vi.restoreAllMocks();
  });

  it('sends credentials on reads without CSRF and attaches X-CSRF-Token on mutations only', async () => {
    const seen: Array<{ method: string; path: string; csrf: string | null; credentials: RequestCredentials }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) => {
        seen.push({
          method: request.method,
          path: new URL(request.url).pathname,
          csrf: request.headers.get('x-csrf-token'),
          credentials: request.credentials,
        });
        if (request.method === 'GET') {
          return jsonResponse({ creations: [], nextCursor: null });
        }
        return jsonResponse({ jobId: '11111111-1111-4111-8111-111111111111' }, 202);
      })
    );

    setFactoryCsrfToken('csrf-factory-token-123456');
    await fetchCreations();
    const refinement = await createRefinement(
      '3f0d5f66-2a1e-4a1c-9f2e-2a1c9f2e2a1c',
      '增加导出按钮',
      '22222222-2222-4222-8222-222222222222',
      'idem-refine-001'
    );
    expect(refinement.jobId).toBe('11111111-1111-4111-8111-111111111111');

    setFactoryCsrfToken('');
    await createRefinement(
      '3f0d5f66-2a1e-4a1c-9f2e-2a1c9f2e2a1c',
      '再次微调',
      '22222222-2222-4222-8222-222222222222',
      'idem-refine-002'
    );

    expect(seen).toEqual([
      {
        method: 'GET',
        path: '/api/v1/app-factory/creations',
        csrf: null,
        credentials: 'include',
      },
      {
        method: 'POST',
        path: '/api/v1/app-factory/creations/3f0d5f66-2a1e-4a1c-9f2e-2a1c9f2e2a1c/refinements',
        csrf: 'csrf-factory-token-123456',
        credentials: 'include',
      },
      {
        method: 'POST',
        path: '/api/v1/app-factory/creations/3f0d5f66-2a1e-4a1c-9f2e-2a1c9f2e2a1c/refinements',
        csrf: null,
        credentials: 'include',
      },
    ]);
  });

  it('deduplicates concurrent 401 reauth calls, refreshes CSRF token, and replays mutations once', async () => {
    let attempt = 0;
    const seenPatches: Array<{ body: string; csrf: string | null }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) => {
        attempt += 1;
        if (request.method === 'PATCH') {
          seenPatches.push({
            body: await request.text(),
            csrf: request.headers.get('x-csrf-token'),
          });
        }
        if (attempt <= 2) {
          return jsonResponse(
            { error: { code: 'UNAUTHENTICATED', message: 'Expired', requestId: `r-${attempt}` } },
            401
          );
        }
        if (request.method === 'PATCH') {
          return jsonResponse({
            id: '3f0d5f66-2a1e-4a1c-9f2e-2a1c9f2e2a1c',
            title: '重试重命名成功',
            updatedAt: '2026-12-15T10:00:00.000Z',
          });
        }
        return jsonResponse({ creations: [], nextCursor: null });
      })
    );

    setFactoryCsrfToken('stale-factory-csrf');
    const reauthMock = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 15));
      setFactoryCsrfToken('fresh-factory-csrf-999');
      return true;
    });
    const authIssueMock = vi.fn();
    setFactoryReauthHandler(reauthMock);
    setFactoryAuthIssueHandler(authIssueMock);

    const [list, renamed] = await Promise.all([
      fetchCreations(),
      renameCreation('3f0d5f66-2a1e-4a1c-9f2e-2a1c9f2e2a1c', '重试重命名成功'),
    ]);

    expect(reauthMock).toHaveBeenCalledTimes(1);
    expect(authIssueMock).not.toHaveBeenCalled();
    expect(list.creations).toEqual([]);
    expect(renamed.title).toBe('重试重命名成功');
    expect(getFactoryCsrfToken()).toBe('fresh-factory-csrf-999');
    expect(seenPatches).toEqual([
      { body: JSON.stringify({ title: '重试重命名成功' }), csrf: 'stale-factory-csrf' },
      { body: JSON.stringify({ title: '重试重命名成功' }), csrf: 'fresh-factory-csrf-999' },
    ]);
  });

  it('skips reauth for /session 401, returns null, and surfaces FactoryApiError (SwhiApiError) on 423', async () => {
    const reauthMock = vi.fn(async () => true);
    const authIssueMock = vi.fn();
    setFactoryReauthHandler(reauthMock);
    setFactoryAuthIssueHandler(authIssueMock);

    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse({ error: { code: 'UNAUTHENTICATED', message: 'No session', requestId: 'r1' } }, 401)
        )
        .mockResolvedValueOnce(
          jsonResponse({ error: { code: 'SESSION_LOCKED', message: 'Locked', requestId: 'r2' } }, 423)
        )
    );

    const session = await fetchFactorySession();
    expect(session).toBeNull();
    expect(reauthMock).not.toHaveBeenCalled();
    expect(authIssueMock).not.toHaveBeenCalled();

    let caught: unknown;
    try {
      await fetchCreations();
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(FactoryApiError);
    expect(caught).toBeInstanceOf(SwhiApiError);
    expect((caught as FactoryApiError).status).toBe(423);
    expect(authIssueMock).toHaveBeenCalledWith('locked');
  });
});

describe('status label mapping', () => {
  it('maps job, version, gate and preview labels', () => {
    expect(jobStatusLabel('queued')).toBe('排队中');
    expect(jobStatusLabel('cancelling')).toBe('取消中');
    expect(jobStatusLabel('succeeded')).toBe('已完成');
    expect(versionStatusLabel('approved')).toBe('验收通过');
    expect(gateStatusLabel('not_run')).toBe('未运行');
    expect(previewStatusLabel('expired')).toBe('已过期');
    expect(previewStatusLabel(null)).toBe('暂无预览');
  });

  it('derives creation status from the live job before installed state', () => {
    expect(
      creationDisplayStatus({
        state: 'active',
        installedVersion: '1.0.0',
        activeJob: { status: 'running' },
        latestVersion: { status: 'approved' },
      })
    ).toEqual({ label: '运行中', tone: 'info' });
    expect(
      creationDisplayStatus({
        state: 'active',
        installedVersion: '1.0.0',
        activeJob: null,
        latestVersion: null,
      })
    ).toEqual({ label: '已安装', tone: 'success' });
    expect(
      creationDisplayStatus({
        state: 'uninstalled',
        installedVersion: null,
        activeJob: null,
        latestVersion: null,
      })
    ).toEqual({ label: '已卸载', tone: 'neutral' });
  });

  it('separates provider, budget and timeout failures', () => {
    expect(
      jobFailureAdvice({
        status: 'failed',
        error: { code: 'provider_auth_failed', message: 'provider rejected', retryable: false },
      })
    ).toMatchObject({ kind: 'provider', title: '模型服务认证失败' });
    expect(
      jobFailureAdvice({
        status: 'blocked',
        error: { code: 'budget_exhausted', message: 'budget', retryable: false },
      })
    ).toMatchObject({ kind: 'budget' });
    expect(
      jobFailureAdvice({
        status: 'failed',
        error: { code: 'deadline_exceeded', message: 'timeout', retryable: true },
      })
    ).toMatchObject({ kind: 'timeout' });
    expect(
      jobFailureAdvice({
        status: 'running',
        error: { code: 'provider_unavailable', message: 'not terminal', retryable: true },
      })
    ).toBeNull();
  });

  it('only treats queued/running/cancelling as active', () => {
    expect(isActiveJobStatus('queued')).toBe(true);
    expect(isActiveJobStatus('running')).toBe(true);
    expect(isActiveJobStatus('cancelling')).toBe(true);
    expect(isActiveJobStatus('succeeded')).toBe(false);
    expect(isActiveJobStatus(null)).toBe(false);
  });

  it('shows recorded gate reasons for a historical generic Runner failure', () => {
    const detail = 'ship 阶段存在未通过门禁 SHIP-EVIDENCE: fail';
    const generic = 'Runner 最终状态不是 succeeded：failed';
    expect(jobFailureAdvice(
      { status: 'failed', error: { code: 'test_gate_failed', message: generic, retryable: false } },
      [{ type: 'job.failed', payload: { reasons: [generic, detail] } }]
    )).toMatchObject({ kind: 'gate', detail });
  });
});

describe('factory routing', () => {
  it('parses create, apps and creation detail host routes', () => {
    expect(parseFactoryRoute('/create')).toEqual({ view: 'create', creationId: null });
    expect(parseFactoryRoute('/')).toEqual({ view: 'create', creationId: null });
    expect(parseFactoryRoute('/apps?tab=releases')).toEqual({ view: 'apps', creationId: null });
    expect(parseFactoryRoute('/creations/3f0d5f66-2a1e-4a1c-9f2e-2a1c9f2e2a1c')).toEqual({
      view: 'apps',
      creationId: '3f0d5f66-2a1e-4a1c-9f2e-2a1c9f2e2a1c',
    });
  });
});

describe('api helpers', () => {
  it('produces an opaque idempotency key', () => {
    const key = newIdempotencyKey();
    expect(key).toMatch(/^[A-Za-z0-9._:-]+$/);
    expect(key.length).toBeGreaterThanOrEqual(8);
  });

  it('maps limit and conflict responses to recoverable copy and preserves domain errors', () => {
    expect(describeFactoryError(new FactoryApiError(429, 'RATE_LIMITED', 'too many'))).toContain(
      '频繁'
    );
    expect(describeFactoryError(new FactoryApiError(409, 'REVISION_CONFLICT', 'conflict'))).toContain(
      '刷新'
    );
    expect(describeFactoryError(new FactoryApiError(403, 'CSRF', 'csrf'))).toContain('CSRF');
    expect(
      describeFactoryError(new FactoryApiError(403, 'BUDGET_APPROVAL_REQUIRED', '仅平台管理员可批准额外配额'))
    ).toBe('仅平台管理员可批准额外配额');
    expect(
      describeFactoryError(new FactoryApiError(409, 'ACTIVE_JOB_EXISTS', '该应用已有正在运行的任务'))
    ).toBe('该应用已有正在运行的任务');
    expect(
      describeFactoryError(new FactoryApiError(503, 'RUNNER_OFFLINE', '隔离执行服务离线，请检查 Runner'))
    ).toBe('隔离执行服务离线，请检查 Runner');
  });

  it('distinguishes model_migration_required and corrupted_checkpoint failures', () => {
    expect(
      jobFailureAdvice({
        status: 'blocked',
        error: { code: 'model_migration_required', message: 'provider switched', retryable: true },
      })
    ).toMatchObject({ kind: 'migration', retryable: true });
    expect(
      jobFailureAdvice({
        status: 'failed',
        error: { code: 'corrupted_checkpoint', message: 'corrupt', retryable: false },
      })
    ).toMatchObject({ kind: 'runtime', retryable: false });
  });

  afterEach(() => {
    setFactoryCsrfToken(null);
    setFactoryReauthHandler(null);
    setFactoryAuthIssueHandler(null);
    vi.restoreAllMocks();
  });

  it('preserves catalogRevision 0 as expectedRevision 0 instead of null', async () => {
    const now = '2026-12-10T10:00:00.000Z';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({
          id: '3f0d5f66-2a1e-4a1c-9f2e-2a1c9f2e2a1c',
          appId: 'factory.demo.app',
          title: '演示应用',
          requirement: '创建一个计算器',
          state: 'active',
          installedVersion: null,
          versionCount: 0,
          catalogRevision: 0,
          activeJob: null,
          latestJob: null,
          latestVersion: null,
          latestOperation: null,
          versions: [],
          refinementHistory: [],
          createdAt: now,
          updatedAt: now,
        })
      )
    );
    const detail = await fetchCreation('3f0d5f66-2a1e-4a1c-9f2e-2a1c9f2e2a1c');
    expect(detail.expectedRevision).toBe(0);
  });

  it('supports dynamic model discovery, renameCreation (PATCH), and deleteCreation (DELETE) with CSRF', async () => {
    setFactoryCsrfToken('csrf-test-token');
    const fetchMock = vi
      .fn<(_: Request) => Promise<Response>>()
      .mockResolvedValueOnce(
        jsonResponse({
          provider: 'qwen',
          baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
          source: 'remote',
          models: [
            { id: 'qwen-plus', supportsVisionHint: false, supportsReasoningHint: false },
            { id: 'qwen3-vl-plus', supportsVisionHint: true, supportsReasoningHint: false },
          ],
        })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          id: '3f0d5f66-2a1e-4a1c-9f2e-2a1c9f2e2a1c',
          title: '马里奥20关',
          updatedAt: '2026-12-10T10:00:00.000Z',
        })
      )
      .mockResolvedValueOnce(jsonResponse({ deleted: true }));
    vi.stubGlobal('fetch', fetchMock);

    const discovered = await discoverProviderModels({ provider: 'qwen', useSavedKey: true, target: 'primary' });
    expect(discovered.models).toHaveLength(2);
    expect(new URL(fetchMock.mock.calls[0]![0].url).pathname).toBe(
      '/api/v1/app-factory/model-settings/models'
    );

    const renamed = await renameCreation('3f0d5f66-2a1e-4a1c-9f2e-2a1c9f2e2a1c', '马里奥20关');
    expect(renamed.title).toBe('马里奥20关');
    expect(fetchMock.mock.calls[1]![0].method).toBe('PATCH');
    expect(fetchMock.mock.calls[1]![0].headers.get('x-csrf-token')).toBe('csrf-test-token');

    const deleted = await deleteCreation('3f0d5f66-2a1e-4a1c-9f2e-2a1c9f2e2a1c');
    expect(deleted.deleted).toBe(true);
    expect(fetchMock.mock.calls[2]![0].method).toBe('DELETE');
    expect(fetchMock.mock.calls[2]![0].headers.get('x-csrf-token')).toBe('csrf-test-token');
  });

  it('fetches and saves budget settings with CSRF protection and supports prototype preview status', async () => {
    expect(previewStatusLabel('prototype')).toBe('原型');
    setFactoryCsrfToken('csrf-budget-token');
    const fetchMock = vi
      .fn<(_: Request) => Promise<Response>>()
      .mockResolvedValueOnce(
        jsonResponse({
          policy: {
            maxModelCalls: 150,
            maxTokens: 4_000_000,
            softTokens: 2_500_000,
            deadlineMinutes: 30,
            onBudgetExceeded: 'pause_for_approval',
            updatedAt: null,
          },
          source: 'env',
        })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          policy: {
            maxModelCalls: 80,
            maxTokens: 2_000_000,
            softTokens: 1_200_000,
            deadlineMinutes: 20,
            onBudgetExceeded: 'fail',
            updatedAt: '2026-12-12T12:00:00.000Z',
          },
          source: 'database',
        })
      );
    vi.stubGlobal('fetch', fetchMock);

    const loaded = await fetchBudgetSettings();
    expect(loaded.source).toBe('env');
    expect(loaded.policy.maxModelCalls).toBe(150);

    const saved = await saveBudgetSettings({
      maxModelCalls: 80,
      maxTokens: 2_000_000,
      softTokens: 1_200_000,
      deadlineMinutes: 20,
      onBudgetExceeded: 'fail',
    });
    expect(saved.source).toBe('database');
    expect(saved.policy.onBudgetExceeded).toBe('fail');
    expect(fetchMock.mock.calls[1]![0].headers.get('x-csrf-token')).toBe('csrf-budget-token');
  });
});
