import type { PlatformApiConfig } from '../config/env.js';

export const CURATED_PROBE_CATALOG = [
  {
    id: 'pm-hello',
    label: 'PM 服务心跳探针',
    domain: 'pm' as const,
    method: 'GET' as const,
    extPath: '/api/v1/ext/pm/hello/',
    upstreamPath: '/sw-pm/hello/',
    description: '验证 production-api → sw-pm 的最小鉴权转发链路',
    defaultBody: null,
  },
  {
    id: 'pm-workbench-calendar',
    label: '工作台日历查询',
    domain: 'pm' as const,
    method: 'POST' as const,
    extPath: '/api/v1/ext/pm/workbench/calendar',
    upstreamPath: '/sw-pm/workbench/calendar',
    description: '验证首页工作台日历只读查询接口（常用于定位 sw-pm 500 故障）',
    defaultBody: {},
  },
  {
    id: 'pm-engineering-page',
    label: '工程分页列表查询',
    domain: 'pm' as const,
    method: 'POST' as const,
    extPath: '/api/v1/ext/pm/engineering/v1/page',
    upstreamPath: '/sw-pm/engineering/v1/page',
    description: '验证工程主数据分页接口与 Int64 字符串安全序列化',
    defaultBody: { pageNum: 1, pageSize: 5 },
  },
  {
    id: 'pm-project-page',
    label: '项目分页列表查询',
    domain: 'pm' as const,
    method: 'POST' as const,
    extPath: '/api/v1/ext/pm/project/v1/page',
    upstreamPath: '/sw-pm/project/v1/page',
    description: '验证项目主数据分页只读接口',
    defaultBody: { pageNum: 1, pageSize: 5 },
  },
  {
    id: 'pm-map-projects',
    label: '项目地图分布查询',
    domain: 'pm' as const,
    method: 'POST' as const,
    extPath: '/api/v1/ext/pm/map/projects',
    upstreamPath: '/sw-pm/map/projects',
    description: '验证地图项目坐标点只读查询接口',
    defaultBody: {},
  },
  {
    id: 'pm-meeting-page',
    label: '会议记录分页查询',
    domain: 'pm' as const,
    method: 'POST' as const,
    extPath: '/api/v1/ext/pm/meeting/page',
    upstreamPath: '/sw-pm/meeting/page',
    description: '验证会议纪要分页查询接口',
    defaultBody: { pageNum: 1, pageSize: 5 },
  },
  {
    id: 'system-user-info',
    label: '企业当前用户信息',
    domain: 'system' as const,
    method: 'GET' as const,
    extPath: '/api/v1/ext/system/user/getInfo',
    upstreamPath: '/system/user/getInfo',
    description: '经由 production-api 代理验证企业身份中心 /system/user/getInfo',
    defaultBody: null,
  },
  {
    id: 'system-menu-routers',
    label: '企业菜单权限路由树',
    domain: 'system' as const,
    method: 'GET' as const,
    extPath: '/api/v1/ext/system/menu/getRouters',
    upstreamPath: '/system/menu/getRouters',
    description: '查看企业菜单权限同步上游源接口连通性（响应经脱敏截断）',
    defaultBody: null,
  },
];

export interface ProductionTracesPayload {
  service: string;
  enterprise: {
    configured: boolean;
    pmBaseUrl: string | null;
    systemBaseUrl: string | null;
    resourceBaseUrl: string | null;
    appIdConfigured: boolean;
    clientIdConfigured: boolean;
    requestTimeoutMs: number | null;
    streamTimeoutMs: number | null;
  };
  totalBuffered: number;
  traces: Array<{
    id: string;
    timestamp: string;
    requestId: string;
    actorLogin: string;
    domain: 'pm' | 'system' | 'resource' | 'unknown';
    method: string;
    extPath: string;
    upstreamPath: string | null;
    forwardedHeaderNames: string[];
    appIdConfigured: boolean;
    clientIdConfigured: boolean;
    requestBodyBytes: number;
    upstreamStatus: number | null;
    upstreamCode: number | null;
    statusCode: number;
    errorCode: string | null;
    upstreamMessage: string | null;
    durationMs: number;
    outcome: 'success' | 'client_error' | 'upstream_error' | 'timeout' | 'auth_error';
    source: 'proxy' | 'probe';
  }>;
}

export interface ProductionProbePayload {
  requestId: string;
  ok: boolean;
  domain: 'pm' | 'system' | 'resource' | 'unknown';
  method: string;
  extPath: string;
  upstreamPath: string | null;
  forwardedHeaderNames: string[];
  appIdConfigured: boolean;
  clientIdConfigured: boolean;
  upstreamStatus: number | null;
  upstreamCode: number | null;
  statusCode: number;
  errorCode: string | null;
  upstreamMessage: string | null;
  durationMs: number;
  responsePreview: string | null;
}

export interface ProductionPublicDocsPayload {
  domain: 'pm' | 'system' | 'resource';
  upstreamPath: string;
  reachable: boolean;
  statusCode: number | null;
  durationMs: number;
  title: string | null;
  pathCount: number | null;
  errorMessage: string | null;
}

export async function callProductionDiagnostics<T>(
  config: PlatformApiConfig,
  path: string,
  init: { method: 'GET' | 'POST'; body?: unknown }
): Promise<{ ok: true; data: T } | { ok: false; statusCode: number; message: string }> {
  const baseUrl = config.productionDiagnosticsUrl;
  const token = config.productionDiagnosticsToken;
  if (!baseUrl || !token) {
    return {
      ok: false,
      statusCode: 503,
      message: '未配置 production-api 内部诊断地址或提供者凭据',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, '')}${path}`, {
      method: init.method,
      redirect: 'error',
      signal: controller.signal,
      headers: {
        authorization: `Bearer ${token}`,
        ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });

    const text = await res.text();
    if (!res.ok) {
      let msg = `production-api 诊断接口返回 HTTP ${res.status}`;
      if (res.status === 404) {
        msg = 'production-api 未开启 DIAGNOSTICS_ENABLED=true（返回 404）';
      } else {
        try {
          const parsed = JSON.parse(text) as { error?: { message?: string } };
          if (parsed?.error?.message) {
            msg = parsed.error.message;
          }
        } catch {
          // ignore non-JSON error bodies
        }
      }
      return { ok: false, statusCode: res.status, message: msg };
    }
    return { ok: true, data: JSON.parse(text) as T };
  } catch (err) {
    return {
      ok: false,
      statusCode: 503,
      message: controller.signal.aborted
        ? '调用 production-api 内部诊断接口超时（12s）'
        : `无法连接 production-api 内部诊断接口（${err instanceof Error ? err.name : 'network_error'}）`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function summarizeBaseUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return null;
  }
}
