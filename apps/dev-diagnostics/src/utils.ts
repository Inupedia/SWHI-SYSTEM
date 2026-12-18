import type { Tone } from '@swhi/system-ui';
import type {
  DiagnosticsCheckStage,
  DiagnosticsProbeRunResponse,
  DiagnosticsTraceItem,
} from './api';

export type DiagnosticsView = 'connectivity' | 'traces' | 'probes' | 'permissions';

export const VIEW_META: Record<
  DiagnosticsView,
  { title: string; subtitle: string; route: string }
> = {
  connectivity: {
    title: '分层链路自检',
    subtitle: '逐层验证 SWHI 平台会话、企业令牌桥接、上游 OpenAPI 连通性与 BFF 业务转发',
    route: '/connectivity',
  },
  traces: {
    title: '转发追踪流',
    subtitle: '查看最近经由 production-api 转发的企业接口脱敏记录，一键复制 Request ID 与排查摘要',
    route: '/traces',
  },
  probes: {
    title: '白名单契约试调',
    subtitle: '通过真实令牌桥接执行受控只读接口试调，响应体自动脱敏截断',
    route: '/probes',
  },
  permissions: {
    title: '权限与契约核对',
    subtitle: '核对当前账号身份域、企业令牌托管状态、SDK 能力与应用权限清单',
    route: '/permissions',
  },
};

export function stageStatusMeta(status: DiagnosticsCheckStage['status']): {
  label: string;
  tone: Tone;
} {
  switch (status) {
    case 'pass':
      return { label: '通过', tone: 'success' };
    case 'warn':
      return { label: '告警', tone: 'warning' };
    case 'fail':
      return { label: '失败', tone: 'danger' };
    case 'skip':
      return { label: '跳过', tone: 'neutral' };
  }
}

export function overallStatusMeta(status: 'healthy' | 'degraded' | 'broken'): {
  label: string;
  tone: Tone;
} {
  switch (status) {
    case 'healthy':
      return { label: '全链路正常', tone: 'success' };
    case 'degraded':
      return { label: '部分异常 / 上游报错', tone: 'warning' };
    case 'broken':
      return { label: '链路中断', tone: 'danger' };
  }
}

export function traceOutcomeMeta(outcome: DiagnosticsTraceItem['outcome']): {
  label: string;
  tone: Tone;
} {
  switch (outcome) {
    case 'success':
      return { label: '成功', tone: 'success' };
    case 'upstream_error':
      return { label: '上游错误', tone: 'danger' };
    case 'auth_error':
      return { label: '鉴权失败', tone: 'warning' };
    case 'timeout':
      return { label: '超时', tone: 'warning' };
    case 'client_error':
      return { label: '客户端错误', tone: 'neutral' };
  }
}

export function domainLabel(domain: string): string {
  switch (domain) {
    case 'pm':
      return '项目管理 (sw-pm)';
    case 'system':
      return '企业系统 (system)';
    case 'resource':
      return '资源中心 (resource)';
    default:
      return '未匹配域';
  }
}

export function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString('zh-CN', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('zh-CN', { hour12: false });
}

/**
 * Formats a clean, zero-secret Markdown diagnostic snippet ready to paste
 * into cross-team chat or issue trackers.
 */
export function formatTraceReport(trace: DiagnosticsTraceItem): string {
  const lines = [
    `[SWHI 网关转发诊断回执]`,
    `- Request ID: ${trace.requestId}`,
    `- 时间: ${trace.timestamp}`,
    `- 来源: ${trace.source === 'probe' ? '诊断探针' : '实时 BFF 转发'} (用户: ${trace.actorLogin})`,
    `- 请求: ${trace.method} ${trace.upstreamPath ?? trace.extPath} (域: ${trace.domain})`,
    `- BFF 状态: HTTP ${trace.statusCode}${trace.errorCode ? ` (${trace.errorCode})` : ''}`,
    `- 上游状态: HTTP ${trace.upstreamStatus ?? '-'} / 业务码 ${trace.upstreamCode ?? '-'}`,
    `- 耗时: ${trace.durationMs} ms`,
    `- 透传请求头名称: ${trace.forwardedHeaderNames.length > 0 ? trace.forwardedHeaderNames.join(', ') : '(无)'}`,
    `- AppId/ClientId: AppId=${trace.appIdConfigured ? '已配置' : '未配置'}, ClientId=${trace.clientIdConfigured ? '已配置' : '未配置'}`,
  ];
  if (trace.upstreamMessage) {
    lines.push(`- 上游提示: ${trace.upstreamMessage}`);
  }
  return lines.join('\n');
}

export function formatProbeReport(probe: DiagnosticsProbeRunResponse): string {
  const lines = [
    `[SWHI 白名单试调诊断回执]`,
    `- Request ID: ${probe.requestId}`,
    `- 请求: ${probe.method} ${probe.upstreamPath ?? probe.extPath} (域: ${probe.domain})`,
    `- BFF 状态: HTTP ${probe.statusCode}${probe.errorCode ? ` (${probe.errorCode})` : ''}`,
    `- 上游状态: HTTP ${probe.upstreamStatus ?? '-'} / 业务码 ${probe.upstreamCode ?? '-'}`,
    `- 耗时: ${probe.durationMs} ms`,
    `- 透传请求头名称: ${probe.forwardedHeaderNames.length > 0 ? probe.forwardedHeaderNames.join(', ') : '(无)'}`,
  ];
  if (probe.upstreamMessage) {
    lines.push(`- 上游提示: ${probe.upstreamMessage}`);
  }
  return lines.join('\n');
}

export function validateProbeJsonInput(
  raw: string
): { ok: true; value: Record<string, unknown> | undefined } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: {} };
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: '请求体必须是 JSON 对象（例如 {} 或 {"pageNum": 1}）' };
    }
    return { ok: true, value: parsed as Record<string, unknown> };
  } catch (err) {
    return {
      ok: false,
      error: `JSON 语法错误：${err instanceof Error ? err.message : '无法解析'}`,
    };
  }
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  return false;
}
