import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SystemUIProvider } from '@swhi/system-ui';
import type {
  DiagnosticsConnectivityResponse,
  DiagnosticsOverviewResponse,
  DiagnosticsTraceItem,
} from '../api';
import { ConnectivityPanel } from '../features/ConnectivityPanel';
import { PermissionsPanel } from '../features/PermissionsPanel';
import { ProbePanel } from '../features/ProbePanel';
import {
  formatProbeReport,
  formatTraceReport,
  overallStatusMeta,
  stageStatusMeta,
  traceOutcomeMeta,
  validateProbeJsonInput,
} from '../utils';

function renderWithProvider(node: React.ReactElement): string {
  return renderToStaticMarkup(<SystemUIProvider>{node}</SystemUIProvider>);
}

const SAMPLE_TRACE: DiagnosticsTraceItem = {
  id: 'tr-1',
  timestamp: '2026-12-18T03:00:00.000Z',
  requestId: 'req-abc-123',
  actorLogin: 'dev1',
  domain: 'pm',
  method: 'POST',
  extPath: '/api/v1/ext/pm/workbench/calendar',
  upstreamPath: '/sw-pm/workbench/calendar',
  forwardedHeaderNames: ['appid', 'authorization'],
  appIdConfigured: true,
  clientIdConfigured: false,
  requestBodyBytes: 2,
  upstreamStatus: 200,
  upstreamCode: 500,
  statusCode: 502,
  errorCode: 'UPSTREAM_BUSINESS_ERROR',
  upstreamMessage: '服务器内部错误，请联系管理员。',
  durationMs: 31,
  outcome: 'upstream_error',
  source: 'proxy',
};

const SAMPLE_CONNECTIVITY: DiagnosticsConnectivityResponse = {
  checkedAt: '2026-12-18T03:00:00.000Z',
  overallStatus: 'degraded',
  diagnosis: 'SWHI 平台与网络正常，故障定位为 sw-pm 内部返回 code=500。',
  stages: [
    {
      id: 'platform_session',
      label: 'SWHI 平台会话与授权校验',
      layer: 'platform',
      status: 'pass',
      durationMs: 1,
      httpStatus: 200,
      upstreamCode: null,
      errorCode: null,
      requestId: 'req-plat-1',
      summary: '当前账号 dev1 会话有效',
      hint: null,
      forwardedHeaderNames: [],
    },
    {
      id: 'production_bff_calendar',
      label: 'BFF 业务接口探针（POST /sw-pm/workbench/calendar）',
      layer: 'production_bff',
      status: 'fail',
      durationMs: 28,
      httpStatus: 200,
      upstreamCode: 500,
      errorCode: 'UPSTREAM_BUSINESS_ERROR',
      requestId: 'req-cal-500',
      summary: '上游返回 code=500',
      hint: '请复制 Request ID 交给 sw-pm 研发团队排查应用日志。',
      forwardedHeaderNames: ['appid', 'authorization'],
    },
  ],
};

const SAMPLE_OVERVIEW: DiagnosticsOverviewResponse = {
  checkedAt: '2026-12-18T03:00:00.000Z',
  user: {
    id: '11111111-1111-4111-8111-111111111111',
    login: 'dev1',
    enterpriseLogin: 'ent_dev1',
    displayName: '联调工程师',
    roles: ['employee'],
    isPlatformAdmin: false,
  },
  authMode: 'enterprise',
  authRealm: 'enterprise:test-realm',
  enterprise: {
    configured: true,
    baseUrl: 'http://upstream.internal/wg-api',
    tenantId: '000000',
    appIdConfigured: true,
    hasUpstreamToken: true,
    tokenDecryptable: true,
    sessionExpiresAt: '2026-12-18T11:00:00.000Z',
  },
  productionDiagnostics: {
    reachable: true,
    configured: true,
    totalBufferedTraces: 12,
    enterprise: {
      configured: true,
      pmBaseUrl: 'http://upstream.internal/wg-api',
      systemBaseUrl: 'http://upstream.internal/wg-api',
      resourceBaseUrl: 'http://upstream.internal/wg-api',
      appIdConfigured: true,
      clientIdConfigured: false,
      requestTimeoutMs: 15000,
      streamTimeoutMs: 60000,
    },
    errorMessage: null,
  },
  grants: [
    {
      appId: 'dev.diagnostics',
      appName: '网关与联调诊断',
      enabled: true,
      trustMode: 'trusted_internal',
      origin: 'http://127.0.0.1:5178',
      allowedCapabilities: ['session:summary', 'theme:read'],
      grantedPermissions: ['*'],
    },
  ],
  probeCatalog: [
    {
      id: 'pm-hello',
      label: 'PM 服务心跳探针',
      domain: 'pm',
      method: 'GET',
      extPath: '/api/v1/ext/pm/hello/',
      upstreamPath: '/sw-pm/hello/',
      description: '验证 production-api → sw-pm 最小鉴权转发链路',
      defaultBody: null,
    },
  ],
};

describe('@swhi/dev-diagnostics utilities and panels', () => {
  it('validates probe JSON input strictly as JSON object', () => {
    expect(validateProbeJsonInput('')).toEqual({ ok: true, value: {} });
    expect(validateProbeJsonInput('{"pageNum": 1}')).toEqual({ ok: true, value: { pageNum: 1 } });
    expect(validateProbeJsonInput('[1, 2]').ok).toBe(false);
    expect(validateProbeJsonInput('{invalid').ok).toBe(false);
  });

  it('formats zero-secret diagnostic snippets for cross-team handoff', () => {
    const traceSnippet = formatTraceReport(SAMPLE_TRACE);
    expect(traceSnippet).toContain('req-abc-123');
    expect(traceSnippet).toContain('/sw-pm/workbench/calendar');
    expect(traceSnippet).toContain('appid, authorization');
    expect(traceSnippet).toContain('服务器内部错误，请联系管理员。');

    const probeSnippet = formatProbeReport({
      requestId: 'req-probe-1',
      ok: true,
      domain: 'pm',
      method: 'GET',
      extPath: '/api/v1/ext/pm/hello/',
      upstreamPath: '/sw-pm/hello/',
      forwardedHeaderNames: ['appid', 'authorization'],
      appIdConfigured: true,
      clientIdConfigured: false,
      upstreamStatus: 200,
      upstreamCode: 200,
      statusCode: 200,
      errorCode: null,
      upstreamMessage: null,
      durationMs: 14,
      responsePreview: '{"code":200}',
    });
    expect(probeSnippet).toContain('req-probe-1');
    expect(probeSnippet).toContain('/sw-pm/hello/');

    expect(overallStatusMeta('degraded').tone).toBe('warning');
    expect(stageStatusMeta('fail').tone).toBe('danger');
    expect(traceOutcomeMeta('upstream_error').tone).toBe('danger');
  });

  it('renders ConnectivityPanel, ProbePanel, and PermissionsPanel cleanly with SystemUIProvider', () => {
    const connectivityHtml = renderWithProvider(
      <ConnectivityPanel
        result={SAMPLE_CONNECTIVITY}
        running={false}
        error={null}
        onRun={vi.fn()}
        onOpenTraces={vi.fn()}
      />
    );
    expect(connectivityHtml).toContain('分层链路自检');
    expect(connectivityHtml).toContain('req-cal-500');
    expect(connectivityHtml).toContain('UPSTREAM_BUSINESS_ERROR');

    const probeHtml = renderWithProvider(<ProbePanel catalog={SAMPLE_OVERVIEW.probeCatalog} />);
    expect(probeHtml).toContain('白名单契约试调');
    expect(probeHtml).toContain('/api/v1/ext/pm/hello/');

    const permissionsHtml = renderWithProvider(
      <PermissionsPanel
        overview={SAMPLE_OVERVIEW}
        loading={false}
        sdkCapabilities={['session:summary', 'theme:read']}
        sdkVersion={1}
        onRefresh={vi.fn()}
      />
    );
    expect(permissionsHtml).toContain('权限与契约核对');
    expect(permissionsHtml).toContain('已加密托管且解密校验通过');
    expect(permissionsHtml).toContain('dev.diagnostics');
  });

  it('keeps App.tsx free of deprecated top-bar authBadge or SWHI auth pill copy', () => {
    const appSource = fs.readFileSync(path.resolve(import.meta.dirname, '../App.tsx'), 'utf8');
    expect(appSource).not.toContain('authBadge');
    expect(appSource).not.toContain('AuthStatusBadge');
    expect(appSource).not.toContain('SWHI 统一认证');
  });
});
