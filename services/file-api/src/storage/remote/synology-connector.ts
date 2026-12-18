import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import type { ByteRangeRequest, ReadStreamResult } from '../adapter.js';
import { StorageError } from '../adapter.js';
import {
  normalizeRemotePath,
  RemoteAuthError,
  type RemoteCredentials,
  type RemoteEntry,
  type RemoteHealth,
  type RemoteStatResult,
  type RemoteStorageConnector,
  type VerifyCredentialsResult,
} from './types.js';

interface SynoResponse<T> {
  success: boolean;
  data?: T;
  error?: { code: number };
}

interface SynoShareItem {
  name: string;
  path: string;
  isdir: boolean;
  additional?: {
    size?: number;
    time?: { mtime?: number };
    volume_status?: { freespace?: number; totalspace?: number; readonly?: boolean };
  };
}

interface SynoFileItem {
  name: string;
  path: string;
  isdir: boolean;
  additional?: {
    size?: number;
    time?: { mtime?: number };
  };
}

interface CachedSid {
  sid: string;
  expiresAt: number;
}

const SID_CACHE_TTL_MS = 10 * 60 * 1000;
const SESSION_EXPIRED_CODES = new Set([105, 106, 107, 119]);
const AUTH_ERROR_CODES = new Set([400, 401, 402, 403, 404, 406, 407]);

export interface SynologyConnectorOptions {
  baseUrl: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export class SynologyConnector implements RemoteStorageConnector {
  readonly protocol = 'synology' as const;
  readonly authMode = 'per_user' as const;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly sidCache = new Map<string, CachedSid>();

  constructor(options: SynologyConnectorOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private cacheKey(credentials: RemoteCredentials): string {
    return `${credentials.domain ?? ''}\\${credentials.username}`;
  }

  private toSynoPath(remotePath: string): string {
    const clean = normalizeRemotePath(remotePath);
    return clean ? `/${clean}` : '';
  }

  private async login(credentials: RemoteCredentials, signal?: AbortSignal): Promise<string> {
    const body = new URLSearchParams({
      api: 'SYNO.API.Auth',
      version: '6',
      method: 'login',
      account: credentials.domain ? `${credentials.domain}\\${credentials.username}` : credentials.username,
      passwd: credentials.password,
      session: 'FileStation',
      format: 'sid',
    });

    const response = await this.fetchImpl(`${this.baseUrl}/webapi/entry.cgi`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(this.timeoutMs)]) : AbortSignal.timeout(this.timeoutMs),
    });

    if (!response.ok) {
      throw new StorageError('MOUNT_UNAVAILABLE', `Synology DSM returned HTTP ${response.status}`, 503);
    }
    const payload = (await response.json()) as SynoResponse<{ sid: string }>;
    if (!payload.success || !payload.data?.sid) {
      const code = payload.error?.code;
      if (code !== undefined && AUTH_ERROR_CODES.has(code)) {
        throw new RemoteAuthError('NAS_AUTH_FAILED', '群晖 NAS 账号或密码验证失败（或需要二次验证）');
      }
      throw new StorageError('MOUNT_UNAVAILABLE', `Synology auth failed (code ${code ?? 'unknown'})`, 503);
    }

    const sid = payload.data.sid;
    this.sidCache.set(this.cacheKey(credentials), { sid, expiresAt: Date.now() + SID_CACHE_TTL_MS });
    return sid;
  }

  private async getSid(credentials: RemoteCredentials | undefined, forceRefresh = false, signal?: AbortSignal): Promise<string> {
    if (!credentials?.username) {
      throw new RemoteAuthError('NAS_CREDENTIALS_REQUIRED', '请先绑定您的群晖 NAS 账号以访问文件');
    }
    const key = this.cacheKey(credentials);
    if (!forceRefresh) {
      const cached = this.sidCache.get(key);
      if (cached && cached.expiresAt > Date.now()) return cached.sid;
    }
    return this.login(credentials, signal);
  }

  private async callApi<T>(
    params: Record<string, string>,
    credentials: RemoteCredentials | undefined,
    signal?: AbortSignal
  ): Promise<T> {
    const run = async (forceRefresh: boolean): Promise<SynoResponse<T>> => {
      const sid = await this.getSid(credentials, forceRefresh, signal);
      const query = new URLSearchParams({ ...params, _sid: sid });
      const response = await this.fetchImpl(`${this.baseUrl}/webapi/entry.cgi?${query.toString()}`, {
        method: 'GET',
        redirect: 'error',
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(this.timeoutMs)]) : AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) {
        throw new StorageError('MOUNT_UNAVAILABLE', `Synology API HTTP ${response.status}`, 503);
      }
      return (await response.json()) as SynoResponse<T>;
    };

    let result = await run(false);
    if (!result.success && result.error?.code !== undefined && SESSION_EXPIRED_CODES.has(result.error.code)) {
      result = await run(true);
    }

    if (!result.success || result.data === undefined) {
      const code = result.error?.code;
      if (code === 408 || code === 418) {
        throw new StorageError('NOT_FOUND', 'Remote file or folder does not exist on NAS', 404);
      }
      if (code !== undefined && (AUTH_ERROR_CODES.has(code) || SESSION_EXPIRED_CODES.has(code))) {
        throw new RemoteAuthError('NAS_AUTH_FAILED', '群晖 NAS 会话已失效或无权访问');
      }
      throw new StorageError('MOUNT_UNAVAILABLE', `Synology API error (code ${code ?? 'unknown'})`, 503);
    }
    return result.data;
  }

  async disconnectSession(credentials: RemoteCredentials): Promise<void> {
    const key = this.cacheKey(credentials);
    const cached = this.sidCache.get(key);
    this.sidCache.delete(key);
    if (!cached) return;
    const body = new URLSearchParams({
      api: 'SYNO.API.Auth',
      version: '6',
      method: 'logout',
      session: 'FileStation',
      _sid: cached.sid,
    });
    await this.fetchImpl(`${this.baseUrl}/webapi/entry.cgi`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      redirect: 'error',
      signal: AbortSignal.timeout(4000),
    }).catch(() => {});
  }

  private async fetchShares(credentials: RemoteCredentials, signal?: AbortSignal): Promise<SynoShareItem[]> {
    const data = await this.callApi<{ shares: SynoShareItem[] }>(
      {
        api: 'SYNO.FileStation.List',
        version: '2',
        method: 'list_share',
        additional: JSON.stringify(['size', 'time', 'volume_status']),
      },
      credentials,
      signal
    );
    return data.shares ?? [];
  }

  private aggregateCapacity(shares: SynoShareItem[]): { capacityBytes?: number; availableBytes?: number } {
    let maxTotal = 0;
    let maxFree = 0;
    for (const share of shares) {
      const vs = share.additional?.volume_status;
      if (vs?.totalspace && vs.totalspace > maxTotal) {
        maxTotal = vs.totalspace;
        maxFree = vs.freespace ?? 0;
      }
    }
    return maxTotal > 0 ? { capacityBytes: maxTotal, availableBytes: maxFree } : {};
  }

  async probe(credentials?: RemoteCredentials, signal?: AbortSignal): Promise<RemoteHealth> {
    if (!credentials) {
      try {
        const res = await this.fetchImpl(
          `${this.baseUrl}/webapi/query.cgi?api=SYNO.API.Info&version=1&method=query&query=SYNO.FileStation.List`,
          {
            redirect: 'error',
            signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(3500)]) : AbortSignal.timeout(3500),
          }
        );
        if (res.ok) return { status: 'online', connectionStatus: 'needs_credentials' };
        return { status: 'degraded', connectionStatus: 'needs_credentials' };
      } catch {
        return { status: 'offline', connectionStatus: 'offline' };
      }
    }
    try {
      const shares = await this.fetchShares(credentials, signal);
      return {
        status: 'online',
        connectionStatus: 'connected',
        ...this.aggregateCapacity(shares),
      };
    } catch (err) {
      if (err instanceof RemoteAuthError) {
        return { status: 'degraded', connectionStatus: 'auth_failed' };
      }
      return { status: 'offline', connectionStatus: 'offline' };
    }
  }

  async verifyCredentials(credentials: RemoteCredentials, signal?: AbortSignal): Promise<VerifyCredentialsResult> {
    try {
      await this.getSid(credentials, true, signal);
      const shares = await this.fetchShares(credentials, signal);
      return { ok: true, ...this.aggregateCapacity(shares) };
    } catch (err) {
      if (err instanceof RemoteAuthError) {
        return { ok: false, code: 'AUTH_FAILED', message: err.message };
      }
      return { ok: false, code: 'OFFLINE', message: '无法连接群晖 NAS，请检查内网连通性或端口。' };
    }
  }

  async listDirectory(remotePath: string, credentials?: RemoteCredentials, signal?: AbortSignal): Promise<RemoteEntry[]> {
    const clean = normalizeRemotePath(remotePath);
    if (!clean) {
      const shares = await this.fetchShares(credentials!, signal);
      return shares
        .filter((share) => share.name && !share.name.startsWith('.'))
        .map((share) => {
          const mtimeSec = share.additional?.time?.mtime ?? 0;
          const updatedAt = mtimeSec > 0 ? new Date(mtimeSec * 1000) : new Date();
          return {
            remotePath: normalizeRemotePath(share.path || share.name),
            name: share.name,
            kind: 'folder' as const,
            sizeBytes: 0,
            updatedAt,
            etag: null,
          };
        });
    }

    const folderPath = this.toSynoPath(clean);
    const entries: RemoteEntry[] = [];
    let offset = 0;
    const limit = 500;
    for (;;) {
      const data = await this.callApi<{ total: number; offset: number; files: SynoFileItem[] }>(
        {
          api: 'SYNO.FileStation.List',
          version: '2',
          method: 'list',
          folder_path: folderPath,
          offset: String(offset),
          limit: String(limit),
          additional: JSON.stringify(['size', 'time']),
        },
        credentials,
        signal
      );
      const batch = data.files ?? [];
      for (const item of batch) {
        if (!item.name || item.name.startsWith('.') || item.name === '@eaDir') continue;
        const sizeBytes = item.isdir ? 0 : Number(item.additional?.size ?? 0);
        const mtimeSec = item.additional?.time?.mtime ?? 0;
        const updatedAt = mtimeSec > 0 ? new Date(mtimeSec * 1000) : new Date();
        entries.push({
          remotePath: normalizeRemotePath(item.path),
          name: item.name,
          kind: item.isdir ? 'folder' : 'file',
          sizeBytes,
          updatedAt,
          etag: item.isdir ? null : `"syno-${sizeBytes}-${mtimeSec}"`,
        });
      }
      offset += batch.length;
      if (batch.length < limit || offset >= (data.total ?? 0)) break;
    }
    return entries;
  }

  async stat(remotePath: string, credentials?: RemoteCredentials, signal?: AbortSignal): Promise<RemoteStatResult> {
    const clean = normalizeRemotePath(remotePath);
    if (!clean) {
      return { exists: true, kind: 'folder', sizeBytes: 0, updatedAt: new Date(), etag: null };
    }
    const synoPath = this.toSynoPath(clean);
    let data: { files: Array<SynoFileItem & { code?: number }> };
    try {
      data = await this.callApi<{ files: Array<SynoFileItem & { code?: number }> }>(
        {
          api: 'SYNO.FileStation.List',
          version: '2',
          method: 'getinfo',
          path: JSON.stringify([synoPath]),
          additional: JSON.stringify(['size', 'time']),
        },
        credentials,
        signal
      );
    } catch (err) {
      if (err instanceof StorageError && err.code === 'NOT_FOUND') {
        return { exists: false, kind: 'file', sizeBytes: 0, updatedAt: new Date(0), etag: null };
      }
      throw err;
    }
    const item = data.files?.[0];
    if (!item || item.code) {
      return { exists: false, kind: 'file', sizeBytes: 0, updatedAt: new Date(0), etag: null };
    }
    const sizeBytes = item.isdir ? 0 : Number(item.additional?.size ?? 0);
    const mtimeSec = item.additional?.time?.mtime ?? 0;
    return {
      exists: true,
      kind: item.isdir ? 'folder' : 'file',
      sizeBytes,
      updatedAt: mtimeSec > 0 ? new Date(mtimeSec * 1000) : new Date(),
      etag: item.isdir ? null : `"syno-${sizeBytes}-${mtimeSec}"`,
    };
  }

  async openReadStream(
    remotePath: string,
    range?: ByteRangeRequest,
    credentials?: RemoteCredentials,
    signal?: AbortSignal
  ): Promise<ReadStreamResult> {
    const clean = normalizeRemotePath(remotePath);
    if (!clean) throw new StorageError('NOT_FOUND', 'Target is a directory', 400);

    const st = await this.stat(clean, credentials, signal);
    if (!st.exists || st.kind !== 'file') {
      throw new StorageError('NOT_FOUND', 'File not found on Synology NAS', 404);
    }

    const totalSize = st.sizeBytes;
    let start = 0;
    let end = Math.max(0, totalSize - 1);

    const headers: Record<string, string> = {};
    if (range) {
      if (totalSize === 0 || range.start < 0 || range.start >= totalSize || range.end < range.start) {
        throw new StorageError('INVALID_RANGE', 'Requested byte range is not satisfiable', 416);
      }
      start = range.start;
      end = Math.min(range.end, totalSize - 1);
      headers.Range = `bytes=${start}-${end}`;
    }

    const fetchDownload = async (forceRefresh: boolean) => {
      const sid = await this.getSid(credentials, forceRefresh, signal);
      const query = new URLSearchParams({
        api: 'SYNO.FileStation.Download',
        version: '2',
        method: 'download',
        path: JSON.stringify([this.toSynoPath(clean)]),
        mode: 'open',
        _sid: sid,
      });
      return this.fetchImpl(`${this.baseUrl}/webapi/entry.cgi?${query.toString()}`, {
        method: 'GET',
        headers,
        redirect: 'error',
        signal,
      });
    };

    let response = await fetchDownload(false);
    // If Synology returns JSON error (expired sid), retry once after re-login
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json') && response.status === 200) {
      const errBody = (await response.json().catch(() => null)) as SynoResponse<unknown> | null;
      if (errBody && !errBody.success && errBody.error?.code && SESSION_EXPIRED_CODES.has(errBody.error.code)) {
        response = await fetchDownload(true);
      } else {
        throw new StorageError('NOT_FOUND', 'Synology download rejected', 404);
      }
    }

    if (response.status === 416) {
      throw new StorageError('INVALID_RANGE', 'Requested byte range is not satisfiable', 416);
    }
    if (!response.ok || !response.body) {
      throw new StorageError('MOUNT_UNAVAILABLE', `Synology download failed (HTTP ${response.status})`, 503);
    }

    const nodeStream = Readable.fromWeb(response.body as unknown as WebReadableStream);
    const serverReturnedPartial = response.status === 206;
    return {
      stream: nodeStream,
      totalSize,
      start: serverReturnedPartial ? start : 0,
      end: serverReturnedPartial ? end : Math.max(0, totalSize - 1),
      isPartial: serverReturnedPartial,
    };
  }
}
