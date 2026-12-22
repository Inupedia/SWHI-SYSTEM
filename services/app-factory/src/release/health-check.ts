import http from 'node:http';
import https from 'node:https';
import type { Pool } from 'pg';
import type { AppFactoryConfig } from '../config/env.js';
import { createGatewayTicket } from '../gateway/tickets.js';
import {
  parseManifest,
  type ReleaseOperationDeps,
  type VersionRow,
} from './operation-store.js';

export async function defaultReleaseHealthCheck(
  pool: Pool,
  config: AppFactoryConfig,
  version: VersionRow,
  ownerUserId: string
): Promise<{ ok: boolean; detail: string }> {
  const ticket = await createGatewayTicket(pool, config, {
    mode: 'release',
    appId: version.app_id,
    origin: version.official_origin,
    version: version.version,
    userId: ownerUserId,
    ttlMs: 60_000,
  });
  try {
    const official = new URL(`${version.official_origin}/__gw/health`);
    official.searchParams.set('__gw', ticket.token);
    let healthUrl = official.toString();
    if (config.gatewayInternalHost) {
      const internal = new URL(
        `${official.pathname}${official.search}`,
        `${official.protocol}//${config.gatewayInternalHost}:${official.port || (official.protocol === 'https:' ? 443 : 80)}/`
      );
      healthUrl = internal.toString();
    }
    let status = 0;
    let body: { ok?: boolean; version?: string; reason?: string; checkedAssets?: number } | null =
      null;
    if (config.gatewayInternalHost) {
      const officialHost = official.host;
      const result = await new Promise<{ status: number; body: string }>((resolve, reject) => {
        const request = (official.protocol === 'https:' ? https : http).request(
          {
            protocol: official.protocol,
            hostname: config.gatewayInternalHost!,
            port: official.port || (official.protocol === 'https:' ? 443 : 80),
            path: `${official.pathname}${official.search}`,
            method: 'GET',
            headers: { host: officialHost },
            timeout: 10_000,
          },
          (response) => {
            const chunks: Buffer[] = [];
            response.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
            response.on('end', () =>
              resolve({
                status: response.statusCode ?? 0,
                body: Buffer.concat(chunks).toString('utf8'),
              })
            );
          }
        );
        request.on('timeout', () => request.destroy(new Error('timeout')));
        request.on('error', reject);
        request.end();
      });
      status = result.status;
      try {
        body = JSON.parse(result.body) as {
          ok?: boolean;
          version?: string;
          reason?: string;
          checkedAssets?: number;
        };
      } catch {
        body = null;
      }
    } else {
      const response = await fetch(healthUrl, { signal: AbortSignal.timeout(10_000) });
      status = response.status;
      body = (await response.json().catch(() => null)) as {
        ok?: boolean;
        version?: string;
        reason?: string;
        checkedAssets?: number;
      } | null;
    }
    if (status < 200 || status >= 300) {
      return {
        ok: false,
        detail: body?.reason ? `${body.reason}（网关返回 ${status}）` : `网关返回 ${status}`,
      };
    }
    if (!body?.ok || body.version !== version.version) {
      return { ok: false, detail: body?.reason ?? '网关健康响应与目标版本不一致' };
    }
    return {
      ok: true,
      detail:
        typeof body.checkedAssets === 'number'
          ? `正式 Origin 入口与 ${body.checkedAssets} 个静态资源健康`
          : '正式 Origin 资源与摘要健康',
    };
  } catch (error) {
    return {
      ok: false,
      detail: `正式 Origin 不可达：${error instanceof Error ? error.message : 'unknown'}`,
    };
  }
}

export async function compensatePlatformPublish(
  deps: ReleaseOperationDeps,
  params: {
    operationId: string;
    appId: string;
    userId: string;
    committedRevision: number;
    previousVersion: VersionRow | null;
  }
): Promise<{ ok: boolean; revision?: number; detail?: string }> {
  const compOpId = `${params.operationId}:compensate`;
  try {
    const prevManifest = params.previousVersion ? parseManifest(params.previousVersion) : null;
    if (prevManifest) {
      const res = await deps.platform.publishApp({
        appId: params.appId,
        manifest: prevManifest,
        enabled: true,
        userId: params.userId,
        expectedRevision: params.committedRevision,
        operationId: compOpId,
      });
      return { ok: true, revision: res.revision };
    }
    const res = await deps.platform.unpublishApp({
      appId: params.appId,
      userId: params.userId,
      expectedRevision: params.committedRevision,
      operationId: compOpId,
    });
    return { ok: true, revision: res.revision };
  } catch (error) {
    return {
      ok: false,
      detail: error instanceof Error ? error.message : 'compensation failed',
    };
  }
}
