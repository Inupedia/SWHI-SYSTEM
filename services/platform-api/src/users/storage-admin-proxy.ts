import type { StorageAdminOverview } from '@swhi/system-contracts';
import type { FastifyReply } from 'fastify';
import type { z } from 'zod';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';

export function buildUnavailableStorageOverview(message: string): StorageAdminOverview {
  return {
    serviceAvailable: false,
    managedBackend: 'posix',
    wgOssEndpointHost: null,
    s3EndpointHost: null,
    s3Bucket: null,
    remoteLocations: [],
    maxUploadBytes: 5 * 1024 * 1024 * 1024,
    totalActiveFiles: 0,
    totalManagedBytes: 0,
    trashedFiles: 0,
    projectSpaceCount: 0,
    retentionCounts: {
      standard: 0,
      pendingSubmission: 0,
      pinnedSubmission: 0,
      archived: 0,
    },
    activeResourceLinks: 0,
    activeEditLocks: 0,
    locations: [],
    checkedAt: new Date().toISOString(),
    errorMessage: message,
  };
}

export async function forwardFileAdminJson<T>(params: {
  config: PlatformApiConfig;
  reply: FastifyReply;
  requestId: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
  body?: unknown;
  schema: z.ZodType<T>;
  timeoutMs?: number;
}): Promise<T | null> {
  const { config, reply, requestId, method, path, body, schema, timeoutMs = 10_000 } = params;
  if (!config.fileApiInternalUrl || !config.fileApiProviderToken) {
    sendApiError(
      reply,
      503,
      'FILE_SERVICE_UNAVAILABLE',
      '统一文件服务（file-api）内部提供者端点尚未启用或未配置。',
      requestId
    );
    return null;
  }

  try {
    const res = await fetch(`${config.fileApiInternalUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${config.fileApiProviderToken}`,
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(timeoutMs),
    });

    const rawText = await res.text();
    let rawJson: unknown = null;
    try {
      rawJson = rawText ? JSON.parse(rawText) : null;
    } catch {
      rawJson = null;
    }

    if (!res.ok) {
      const errEnvelope =
        rawJson &&
        typeof rawJson === 'object' &&
        'error' in rawJson &&
        rawJson.error &&
        typeof rawJson.error === 'object'
          ? (rawJson.error as Record<string, unknown>)
          : null;
      const status =
        res.status === 400 || res.status === 404 || res.status === 409 || res.status === 503
          ? res.status
          : 503;
      sendApiError(
        reply,
        status,
        typeof errEnvelope?.code === 'string' ? errEnvelope.code : 'FILE_SERVICE_ERROR',
        typeof errEnvelope?.message === 'string'
          ? errEnvelope.message
          : `文件服务请求失败（HTTP ${res.status}）`,
        requestId
      );
      return null;
    }

    const parsed = schema.safeParse(rawJson);
    if (!parsed.success) {
      sendApiError(
        reply,
        503,
        'INVALID_UPSTREAM_RESPONSE',
        '文件存储服务返回的数据结构与平台契约不匹配',
        requestId
      );
      return null;
    }
    return parsed.data;
  } catch {
    sendApiError(
      reply,
      503,
      'FILE_SERVICE_UNAVAILABLE',
      '无法连接统一文件服务（file-api），请检查容器运行状态',
      requestId
    );
    return null;
  }
}
