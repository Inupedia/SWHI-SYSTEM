import { AsyncLocalStorage } from 'node:async_hooks';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { StorageError } from './adapter.js';

export interface FileStorageActorContext {
  platformBusinessSessionId?: string;
  userId?: string;
  userLogin?: string;
  uploadFileName?: string;
}

export function setCurrentUploadFileName(fileName: string): void {
  const store = actorStorage.getStore();
  if (store) {
    store.uploadFileName = fileName;
  }
}

const actorStorage = new AsyncLocalStorage<FileStorageActorContext>();

export function runWithStorageActorContext<T>(
  context: FileStorageActorContext,
  fn: () => T
): T {
  return actorStorage.run(context, fn);
}

export function enterStorageActorContext(context: FileStorageActorContext): void {
  actorStorage.enterWith(context);
}

export function getStorageActorContext(): FileStorageActorContext | undefined {
  return actorStorage.getStore();
}

interface CachedTokenEntry {
  accessToken: string;
  expiresAtMs: number;
}

const CACHE_TTL_MS = 25_000;
const MAX_CACHE_ENTRIES = 500;
const ZERO_UUID = '00000000-0000-4000-8000-000000000000';

export class UpstreamOssTokenResolver {
  private readonly cache = new Map<string, CachedTokenEntry>();

  constructor(private readonly platformClient: PlatformAuthClient) {}

  private putCache(key: string, entry: CachedTokenEntry): void {
    if (!this.cache.has(key) && this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = this.cache.keys().next().value;
      if (oldest) this.cache.delete(oldest);
    }
    this.cache.set(key, entry);
  }

  evictCurrentActor(): void {
    const ctx = getStorageActorContext();
    if (!ctx) return;
    if (ctx.platformBusinessSessionId) this.cache.delete(`bs:${ctx.platformBusinessSessionId}`);
    if (ctx.userId) this.cache.delete(`u:${ctx.userId}`);
  }

  async resolveOptionalToken(): Promise<string | null> {
    const ctx = getStorageActorContext();
    if (!ctx) return null;

    const bsid =
      ctx.platformBusinessSessionId && ctx.platformBusinessSessionId !== ZERO_UUID
        ? ctx.platformBusinessSessionId
        : undefined;
    const cacheKey = bsid ? `bs:${bsid}` : ctx.userId ? `u:${ctx.userId}` : null;
    if (!cacheKey) return null;

    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAtMs > Date.now()) {
      return cached.accessToken;
    }

    if (bsid && this.platformClient.getBusinessSessionUpstreamToken) {
      const res = await this.platformClient.getBusinessSessionUpstreamToken(bsid).catch(() => null);
      if (res?.ok) {
        const expMs = Math.min(
          Date.now() + CACHE_TTL_MS,
          Number.isFinite(Date.parse(res.expiresAt)) ? Date.parse(res.expiresAt) : Date.now() + CACHE_TTL_MS
        );
        this.putCache(cacheKey, { accessToken: res.accessToken, expiresAtMs: expMs });
        return res.accessToken;
      }
    }

    if (ctx.userId && this.platformClient.getUserUpstreamToken) {
      const res = await this.platformClient.getUserUpstreamToken(ctx.userId).catch(() => null);
      if (res?.ok) {
        const expMs = Math.min(
          Date.now() + CACHE_TTL_MS,
          Number.isFinite(Date.parse(res.expiresAt)) ? Date.parse(res.expiresAt) : Date.now() + CACHE_TTL_MS
        );
        this.putCache(`u:${ctx.userId}`, { accessToken: res.accessToken, expiresAtMs: expMs });
        return res.accessToken;
      }
    }

    return null;
  }

  evictServiceUser(serviceUserId?: string): void {
    if (serviceUserId) this.cache.delete(`svc:${serviceUserId}`);
  }

  async resolveServiceOrActorToken(options?: {
    serviceToken?: string;
    serviceUserId?: string;
    fallbackUserId?: string;
  }): Promise<string | null> {
    const staticToken = options?.serviceToken?.trim();
    if (staticToken) return staticToken;

    const serviceUid = options?.serviceUserId?.trim();
    if (serviceUid && this.platformClient.getUserUpstreamToken) {
      const cacheKey = `svc:${serviceUid}`;
      const cached = this.cache.get(cacheKey);
      if (cached && cached.expiresAtMs > Date.now()) {
        return cached.accessToken;
      }
      const res = await this.platformClient.getUserUpstreamToken(serviceUid).catch(() => null);
      if (res?.ok) {
        const expMs = Math.min(
          Date.now() + CACHE_TTL_MS,
          Number.isFinite(Date.parse(res.expiresAt))
            ? Date.parse(res.expiresAt)
            : Date.now() + CACHE_TTL_MS
        );
        this.putCache(cacheKey, { accessToken: res.accessToken, expiresAtMs: expMs });
        return res.accessToken;
      }
    }

    const actorToken = await this.resolveOptionalToken();
    if (actorToken) return actorToken;

    const fallbackUid = options?.fallbackUserId?.trim();
    if (fallbackUid && this.platformClient.getUserUpstreamToken) {
      const res = await this.platformClient.getUserUpstreamToken(fallbackUid).catch(() => null);
      if (res?.ok) return res.accessToken;
    }
    return null;
  }

  async requireToken(): Promise<string> {
    const token = await this.resolveOptionalToken();
    if (!token) {
      throw new StorageError(
        'MOUNT_UNAVAILABLE',
        '当前托管存储引擎为企业 wg-api 对象存储，请使用企业统一账号登录后再上传或读取，或在「设置 → 存储」切换存储引擎。',
        503
      );
    }
    return token;
  }
}
