import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildRequestInit,
  deleteCreation,
  describeFactoryError,
  discoverProviderModels,
  FactoryApiError,
  fetchBudgetSettings,
  fetchCreation,
  newIdempotencyKey,
  renameCreation,
  saveBudgetSettings,
  setFactoryCsrfToken,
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

describe('buildRequestInit', () => {
  it('sends credentials on reads and never attaches CSRF to GET', () => {
    const init = buildRequestInit({ method: 'GET' }, 'csrf-token');
    expect(init.credentials).toBe('include');
    expect(init.method).toBe('GET');
    expect(init.headers).toEqual({});
    expect(init.body).toBeUndefined();
  });

  it('attaches CSRF and JSON headers to mutations only', () => {
    const init = buildRequestInit({ method: 'POST', body: { ticket: 'abc' } }, 'csrf-token');
    expect(init.credentials).toBe('include');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      'content-type': 'application/json',
      'x-csrf-token': 'csrf-token',
    });
    expect(init.body).toBe('{"ticket":"abc"}');
  });

  it('omits the CSRF header when no token is available', () => {
    const init = buildRequestInit({ method: 'POST', body: {} }, '');
    expect(init.headers).toEqual({ 'content-type': 'application/json' });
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
    vi.restoreAllMocks();
  });

  it('preserves catalogRevision 0 as expectedRevision 0 instead of null', async () => {
    const now = '2026-12-10T10:00:00.000Z';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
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
        }),
      })
    );
    const detail = await fetchCreation('3f0d5f66-2a1e-4a1c-9f2e-2a1c9f2e2a1c');
    expect(detail.expectedRevision).toBe(0);
  });

  it('supports dynamic model discovery, renameCreation (PATCH), and deleteCreation (DELETE) with CSRF', async () => {
    setFactoryCsrfToken('csrf-test-token');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          provider: 'qwen',
          baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
          source: 'remote',
          models: [
            { id: 'qwen-plus', supportsVisionHint: false, supportsReasoningHint: false },
            { id: 'qwen3-vl-plus', supportsVisionHint: true, supportsReasoningHint: false },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          id: '3f0d5f66-2a1e-4a1c-9f2e-2a1c9f2e2a1c',
          title: '马里奥20关',
          updatedAt: '2026-12-10T10:00:00.000Z',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ deleted: true }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const discovered = await discoverProviderModels({ provider: 'qwen', useSavedKey: true, target: 'primary' });
    expect(discovered.models).toHaveLength(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/app-factory/model-settings/models');

    const renamed = await renameCreation('3f0d5f66-2a1e-4a1c-9f2e-2a1c9f2e2a1c', '马里奥20关');
    expect(renamed.title).toBe('马里奥20关');
    expect((fetchMock.mock.calls[1]?.[1] as RequestInit).method).toBe('PATCH');
    expect((fetchMock.mock.calls[1]?.[1] as RequestInit).headers).toMatchObject({
      'x-csrf-token': 'csrf-test-token',
    });

    const deleted = await deleteCreation('3f0d5f66-2a1e-4a1c-9f2e-2a1c9f2e2a1c');
    expect(deleted.deleted).toBe(true);
    expect((fetchMock.mock.calls[2]?.[1] as RequestInit).method).toBe('DELETE');
    expect((fetchMock.mock.calls[2]?.[1] as RequestInit).headers).toMatchObject({
      'x-csrf-token': 'csrf-test-token',
    });
  });

  it('fetches and saves budget settings with CSRF protection and supports prototype preview status', async () => {
    expect(previewStatusLabel('prototype')).toBe('原型');
    setFactoryCsrfToken('csrf-budget-token');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          policy: {
            maxModelCalls: 150,
            maxTokens: 4_000_000,
            softTokens: 2_500_000,
            deadlineMinutes: 30,
            onBudgetExceeded: 'pause_for_approval',
            updatedAt: null,
          },
          source: 'env',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          policy: {
            maxModelCalls: 80,
            maxTokens: 2_000_000,
            softTokens: 1_200_000,
            deadlineMinutes: 20,
            onBudgetExceeded: 'fail',
            updatedAt: '2026-12-12T12:00:00.000Z',
          },
          source: 'database',
        }),
      });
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
    expect((fetchMock.mock.calls[1]?.[1] as RequestInit).headers).toMatchObject({
      'x-csrf-token': 'csrf-budget-token',
    });
  });
});
