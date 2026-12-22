import type { Pool } from 'pg';
import { recordAuditEvent } from '../audit/audit-service.js';
import { decryptUpstreamToken } from '../auth/crypto.js';
import type { PlatformApiConfig } from '../config/env.js';
import {
  callProductionDiagnostics,
  type ProductionProbePayload,
  type ProductionPublicDocsPayload,
} from './production-client.js';
import {
  DIAGNOSTICS_APP_ID,
  ensureProductionProbeBinding,
  type DiagnosticsActiveSession,
} from './session.js';

export interface ConnectivityStageResult {
  id:
    | 'platform_session'
    | 'upstream_token_bridge'
    | 'enterprise_identity_api'
    | 'upstream_openapi_docs'
    | 'production_bff_hello'
    | 'production_bff_calendar';
  label: string;
  layer:
    | 'platform'
    | 'bridge'
    | 'enterprise_identity'
    | 'upstream_docs'
    | 'production_bff';
  status: 'pass' | 'warn' | 'fail' | 'skip';
  durationMs: number;
  httpStatus: number | null;
  upstreamCode: number | null;
  errorCode: string | null;
  requestId: string | null;
  summary: string;
  hint: string | null;
  forwardedHeaderNames: string[];
}

export interface ConnectivityCheckResult {
  checkedAt: string;
  overallStatus: 'healthy' | 'degraded' | 'broken';
  diagnosis: string;
  stages: ConnectivityStageResult[];
}

export async function runConnectivityCheck(
  pool: Pool,
  config: PlatformApiConfig,
  session: DiagnosticsActiveSession,
  requestId: string
): Promise<ConnectivityCheckResult> {
  const stages: ConnectivityStageResult[] = [];

  // Stage 1: Platform Session
  stages.push({
    id: 'platform_session',
    label: 'SWHI 平台会话与授权校验',
    layer: 'platform',
    status: 'pass',
    durationMs: 1,
    httpStatus: 200,
    upstreamCode: null,
    errorCode: null,
    requestId,
    summary: `当前账号 ${session.user.login} 会话有效（认证域：${config.enterprise ? 'enterprise' : 'local'}）`,
    hint: null,
    forwardedHeaderNames: [],
  });

  // Stage 2: Upstream Token Bridge (strictly in-memory decryption verification; token never leaves server)
  let decryptedToken: string | null = null;
  if (!config.enterprise) {
    stages.push({
      id: 'upstream_token_bridge',
      label: '企业上游令牌桥接（ADR-023）',
      layer: 'bridge',
      status: 'skip',
      durationMs: 0,
      httpStatus: null,
      upstreamCode: null,
      errorCode: 'LOCAL_AUTH_MODE',
      requestId: null,
      summary: '当前平台运行在本地认证模式（AUTH_PROVIDER=local），跳过企业上游令牌检查',
      hint: '如需联调企业上游微服务，请在平台启用 AUTH_PROVIDER=enterprise 并以企业账号登录。',
      forwardedHeaderNames: [],
    });
  } else {
    const rawEnc =
      typeof session.upstreamTokenEnc === 'string' ? session.upstreamTokenEnc.trim() : '';
    decryptedToken = rawEnc ? decryptUpstreamToken(config.csrfSecret, rawEnc) : null;
    if (decryptedToken) {
      stages.push({
        id: 'upstream_token_bridge',
        label: '企业上游令牌桥接（ADR-023）',
        layer: 'bridge',
        status: 'pass',
        durationMs: 1,
        httpStatus: 200,
        upstreamCode: null,
        errorCode: null,
        requestId: null,
        summary: '会话已加密托管企业上游 Bearer 令牌且解密正常（明文绝不下发至浏览器）',
        hint: null,
        forwardedHeaderNames: [],
      });
    } else {
      stages.push({
        id: 'upstream_token_bridge',
        label: '企业上游令牌桥接（ADR-023）',
        layer: 'bridge',
        status: 'fail',
        durationMs: 1,
        httpStatus: 401,
        upstreamCode: null,
        errorCode: 'UPSTREAM_SESSION_EXPIRED',
        requestId: null,
        summary: rawEnc
          ? '企业上游加密令牌解密失败（可能因密钥轮换或损坏）'
          : '当前会话未持有企业上游访问令牌',
        hint: '请退出并重新登录 SWHI 桌面以获取新的企业上游令牌。',
        forwardedHeaderNames: [],
      });
    }
  }

  // Stage 3: Enterprise Identity `/system/user/getInfo`
  if (!config.enterprise) {
    stages.push({
      id: 'enterprise_identity_api',
      label: '企业身份接口（/system/user/getInfo）',
      layer: 'enterprise_identity',
      status: 'skip',
      durationMs: 0,
      httpStatus: null,
      upstreamCode: null,
      errorCode: 'LOCAL_AUTH_MODE',
      requestId: null,
      summary: '本地认证模式下跳过企业身份接口检查',
      hint: null,
      forwardedHeaderNames: [],
    });
  } else if (!decryptedToken) {
    stages.push({
      id: 'enterprise_identity_api',
      label: '企业身份接口（/system/user/getInfo）',
      layer: 'enterprise_identity',
      status: 'skip',
      durationMs: 0,
      httpStatus: null,
      upstreamCode: null,
      errorCode: 'UPSTREAM_SESSION_EXPIRED',
      requestId: null,
      summary: '因上游令牌不可用，跳过 /system/user/getInfo 探测',
      hint: '先重新登录获取有效上游令牌后再执行自检。',
      forwardedHeaderNames: [],
    });
  } else {
    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const idRes = await fetch(`${config.enterprise.baseUrl}/system/user/getInfo`, {
        method: 'GET',
        redirect: 'error',
        signal: controller.signal,
        headers: {
          authorization: `Bearer ${decryptedToken}`,
          appid: config.enterprise.appId,
          accept: 'application/json',
        },
      });
      const durationMs = Date.now() - started;
      const rawText = await idRes.text();
      let code: number | null = null;
      let msg: string | null = null;
      try {
        const body = JSON.parse(rawText) as { code?: unknown; msg?: unknown };
        code = typeof body.code === 'number' ? body.code : null;
        msg = typeof body.msg === 'string' ? body.msg.slice(0, 200) : null;
      } catch {
        // ignore non-JSON
      }
      const ok = idRes.ok && (code === null || code === 200);
      stages.push({
        id: 'enterprise_identity_api',
        label: '企业身份接口（/system/user/getInfo）',
        layer: 'enterprise_identity',
        status: ok ? 'pass' : 'fail',
        durationMs,
        httpStatus: idRes.status,
        upstreamCode: code,
        errorCode: ok
          ? null
          : code === 401 || idRes.status === 401
            ? 'UPSTREAM_UNAUTHORIZED'
            : 'UPSTREAM_IDENTITY_ERROR',
        requestId: null,
        summary: ok
          ? `企业认证中心鉴权通过（HTTP ${idRes.status}${code !== null ? `, code=${code}` : ''}）`
          : `企业认证中心返回异常（HTTP ${idRes.status}${code !== null ? `, code=${code}` : ''}${msg ? `: ${msg}` : ''}）`,
        hint: ok
          ? null
          : code === 401 || idRes.status === 401
            ? '上游令牌已过期或被踢出，请重新登录 SWHI 桌面。'
            : '请检查企业身份中心服务状态与 AppId 配置。',
        forwardedHeaderNames: ['appid', 'authorization'],
      });
    } catch (err) {
      stages.push({
        id: 'enterprise_identity_api',
        label: '企业身份接口（/system/user/getInfo）',
        layer: 'enterprise_identity',
        status: 'fail',
        durationMs: Date.now() - started,
        httpStatus: null,
        upstreamCode: null,
        errorCode: controller.signal.aborted ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_UNREACHABLE',
        requestId: null,
        summary: controller.signal.aborted
          ? '请求企业身份中心超时（8s）'
          : `无法连接企业身份中心（${err instanceof Error ? err.name : 'network_error'}）`,
        hint: '请检查平台服务端与 ENTERPRISE_BASE_URL 的网络连通性。',
        forwardedHeaderNames: ['appid', 'authorization'],
      });
    } finally {
      clearTimeout(timer);
    }
  }

  // Clear local plaintext reference immediately once Stage 3 finishes
  decryptedToken = null;

  // Stage 4: Upstream OpenAPI docs reachability via production-api
  const docsRes = await callProductionDiagnostics<ProductionPublicDocsPayload>(
    config,
    '/api/v1/internal/diagnostics/public-docs-check',
    { method: 'POST', body: { domain: 'pm' } }
  );
  if (!docsRes.ok) {
    stages.push({
      id: 'upstream_openapi_docs',
      label: '上游服务连通性与 OpenAPI（/sw-pm/v3/api-docs）',
      layer: 'upstream_docs',
      status: 'fail',
      durationMs: 0,
      httpStatus: docsRes.statusCode,
      upstreamCode: null,
      errorCode: 'PRODUCTION_DIAGNOSTICS_UNAVAILABLE',
      requestId: null,
      summary: docsRes.message,
      hint: '请确认 production-api 运行正常且已开启 DIAGNOSTICS_ENABLED=true。',
      forwardedHeaderNames: [],
    });
  } else {
    const d = docsRes.data;
    stages.push({
      id: 'upstream_openapi_docs',
      label: '上游服务连通性与 OpenAPI（/sw-pm/v3/api-docs）',
      layer: 'upstream_docs',
      status: d.reachable ? 'pass' : 'fail',
      durationMs: d.durationMs,
      httpStatus: d.statusCode,
      upstreamCode: null,
      errorCode: d.reachable ? null : 'UPSTREAM_DOCS_UNREACHABLE',
      requestId: null,
      summary: d.reachable
        ? `sw-pm 服务网络可达（${d.title ?? 'OpenAPI'}，共暴露 ${d.pathCount ?? 0} 个接口路径）`
        : `sw-pm OpenAPI 不可达：${d.errorMessage ?? '未知错误'}`,
      hint: d.reachable
        ? null
        : '请检查 production-api 到 ENTERPRISE_PM_BASE_URL 的网络路由或 sw-pm 容器是否存活。',
      forwardedHeaderNames: [],
    });
  }

  // Stage 5a & 5b: Real authenticated BFF proxy probes via production-api
  const bindingResult = await ensureProductionProbeBinding(pool, config, session);
  const runBffProbeStage = async (
    stageId: 'production_bff_hello' | 'production_bff_calendar',
    label: string,
    method: 'GET' | 'POST',
    extPath: string,
    body?: Record<string, unknown>
  ) => {
    if (!bindingResult.ok) {
      stages.push({
        id: stageId,
        label,
        layer: 'production_bff',
        status: 'skip',
        durationMs: 0,
        httpStatus: null,
        upstreamCode: null,
        errorCode: bindingResult.code,
        requestId: null,
        summary: bindingResult.message,
        hint: '如需测试业务接口转发，请为当前账号授予 production.management 应用权限。',
        forwardedHeaderNames: [],
      });
      return;
    }

    const probeRes = await callProductionDiagnostics<ProductionProbePayload>(
      config,
      '/api/v1/internal/diagnostics/probe',
      {
        method: 'POST',
        body: {
          actorUserId: session.userId,
          actorLogin: session.user.login,
          platformBusinessSessionId: bindingResult.businessSessionId,
          method,
          extPath,
          ...(body ? { body } : {}),
        },
      }
    );

    if (!probeRes.ok) {
      stages.push({
        id: stageId,
        label,
        layer: 'production_bff',
        status: 'fail',
        durationMs: 0,
        httpStatus: probeRes.statusCode,
        upstreamCode: null,
        errorCode: 'PRODUCTION_DIAGNOSTICS_UNAVAILABLE',
        requestId: null,
        summary: probeRes.message,
        hint: '请检查 production-api 内部诊断接口与网络连接。',
        forwardedHeaderNames: [],
      });
      return;
    }

    const p = probeRes.data;
    let hint: string | null = null;
    if (!p.ok) {
      if (p.upstreamCode === 500 || p.errorCode === 'UPSTREAM_BUSINESS_ERROR') {
        hint = `网关与令牌转发正常，错误由上游业务服务 ${p.upstreamPath ?? ''} 内部返回（code=${p.upstreamCode ?? p.upstreamStatus ?? '?'}）。请复制 Request ID 交给上游服务团队排查应用日志。`;
      } else if (p.statusCode === 401 || p.errorCode === 'UPSTREAM_SESSION_EXPIRED') {
        hint = '上游鉴权未通过，请重新登录桌面刷新企业令牌或检查 AppId / ClientId 头配置。';
      } else if (p.errorCode === 'UPSTREAM_TIMEOUT') {
        hint = '上游接口响应超时，请排查上游数据库慢查询或服务阻塞。';
      } else {
        hint = '请结合下方“转发追踪”中的请求头名称、上游状态码与错误码定位具体环节。';
      }
    }

    stages.push({
      id: stageId,
      label,
      layer: 'production_bff',
      status: p.ok ? 'pass' : 'fail',
      durationMs: p.durationMs,
      httpStatus: p.upstreamStatus ?? p.statusCode,
      upstreamCode: p.upstreamCode,
      errorCode: p.errorCode,
      requestId: p.requestId,
      summary: p.ok
        ? `BFF 代理成功（${method} ${p.upstreamPath ?? extPath} → HTTP ${p.upstreamStatus ?? 200}${p.upstreamCode !== null ? `, code=${p.upstreamCode}` : ''}）`
        : `BFF 代理返回失败（BFF HTTP ${p.statusCode}, 上游 HTTP ${p.upstreamStatus ?? '-'}${p.upstreamCode !== null ? `, code=${p.upstreamCode}` : ''}${p.upstreamMessage ? `：${p.upstreamMessage}` : ''}）`,
      hint,
      forwardedHeaderNames: p.forwardedHeaderNames,
    });
  };

  await runBffProbeStage(
    'production_bff_hello',
    'BFF 代理心跳探针（GET /sw-pm/hello/）',
    'GET',
    '/api/v1/ext/pm/hello/'
  );
  await runBffProbeStage(
    'production_bff_calendar',
    'BFF 业务接口探针（POST /sw-pm/workbench/calendar）',
    'POST',
    '/api/v1/ext/pm/workbench/calendar',
    {}
  );

  // Derive overall status & root-cause diagnosis
  const byId = new Map(stages.map((s) => [s.id, s]));
  const hasFail = stages.some((s) => s.status === 'fail');
  const hasWarn = stages.some((s) => s.status === 'warn');

  let overallStatus: 'healthy' | 'degraded' | 'broken' = 'healthy';
  let diagnosis = '全链路健康：平台会话、企业令牌桥接、上游 OpenAPI 及 BFF 代理探针均正常。';

  if (byId.get('upstream_token_bridge')?.status === 'fail') {
    overallStatus = 'broken';
    diagnosis = '企业上游令牌缺失或解密失败，请重新登录 SWHI 桌面以刷新会话令牌。';
  } else if (byId.get('enterprise_identity_api')?.status === 'fail') {
    overallStatus = 'broken';
    diagnosis =
      '企业统一认证接口（/system/user/getInfo）鉴权或连接异常，请先核查企业身份中心与当前账号令牌状态。';
  } else if (byId.get('upstream_openapi_docs')?.status === 'fail') {
    overallStatus = 'broken';
    diagnosis =
      'production-api 无法连通 sw-pm 上游 OpenAPI，请排查网络路由、ENTERPRISE_PM_BASE_URL 配置或 sw-pm 容器状态。';
  } else if (
    byId.get('production_bff_hello')?.status === 'fail' ||
    byId.get('production_bff_calendar')?.status === 'fail'
  ) {
    const failedBff =
      byId.get('production_bff_calendar')?.status === 'fail'
        ? byId.get('production_bff_calendar')!
        : byId.get('production_bff_hello')!;
    overallStatus = byId.get('upstream_openapi_docs')?.status === 'pass' ? 'degraded' : 'broken';
    if (failedBff.upstreamCode === 500 || failedBff.errorCode === 'UPSTREAM_BUSINESS_ERROR') {
      diagnosis = `SWHI 平台会话、企业身份认证与 sw-pm 网络均正常；故障明确定位为上游业务服务 sw-pm 内部返回业务错误（code=${failedBff.upstreamCode ?? 500}）。请携带 Request ID 交给 sw-pm 研发团队排查上游异常堆栈。`;
    } else {
      diagnosis = `网关基础连通正常，但业务探针失败（${failedBff.errorCode ?? 'ERROR'}）。请查看各层详情与“转发追踪”面板排查具体原因。`;
    }
  } else if (hasFail) {
    overallStatus = 'broken';
    diagnosis = '部分诊断环节失败，请展开各阶段详情排查。';
  } else if (hasWarn) {
    overallStatus = 'degraded';
    diagnosis = '核心链路可用，但存在告警项，建议检查提示信息。';
  } else if (!config.enterprise) {
    overallStatus = 'degraded';
    diagnosis = '平台会话正常，当前处于本地认证模式（未启用企业上游身份桥接）。';
  }

  await recordAuditEvent(pool, {
    actorId: session.userId,
    action: 'diagnostics.connectivity_check',
    targetType: 'app',
    targetId: DIAGNOSTICS_APP_ID,
    outcome: overallStatus === 'broken' ? 'failure' : 'success',
    requestId,
    metadata: { overallStatus },
  });

  return {
    checkedAt: new Date().toISOString(),
    overallStatus,
    diagnosis,
    stages,
  };
}
