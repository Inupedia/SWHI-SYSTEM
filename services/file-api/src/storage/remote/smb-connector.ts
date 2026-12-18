import { createRequire } from 'node:module';
import net from 'node:net';
import { Readable } from 'node:stream';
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

const require = createRequire(import.meta.url);

interface Smb2DirectoryEntry {
  filename: string;
  type: 'File' | 'Directory';
  fileSize: bigint;
  lastWriteTime: Date;
  fileId?: string;
}

interface Smb2FileHandle {
  _id: Buffer;
  isOpen: boolean;
  fileSize: bigint;
  open(path: string, options?: Record<string, unknown>): Promise<void>;
  close(): Promise<void>;
}

interface Smb2Tree {
  readDirectory(path?: string): Promise<Smb2DirectoryEntry[]>;
  request(header: { type: number }, body: Record<string, unknown>): Promise<{ body: { buffer: Buffer } }>;
  disconnect(): Promise<void>;
}

interface Smb2Session {
  connectTree(path: string): Promise<Smb2Tree>;
  logoff(): Promise<void>;
}

interface Smb2ClientInstance {
  authenticate(options: { domain: string; username: string; password: string; forceNtlmVersion?: 'v1' | 'v2' }): Promise<Smb2Session>;
  close(): Promise<void>;
}

interface Smb2Runtime {
  Client: new (host: string, options?: { port?: number; connectTimeout?: number; requestTimeout?: number }) => Smb2ClientInstance;
  File: new (tree: Smb2Tree) => Smb2FileHandle;
  PacketType: { Read: number };
}

let cachedRuntime: Smb2Runtime | null = null;
function loadSmb2(): Smb2Runtime {
  if (!cachedRuntime) {
    const pkg = require('node-smb2') as { Client: Smb2Runtime['Client'] };
    const FileMod = require('node-smb2/dist/client/File.js') as { default: Smb2Runtime['File'] };
    const PacketTypeMod = require('node-smb2/dist/protocol/smb2/PacketType.js') as { default: Smb2Runtime['PacketType'] };
    cachedRuntime = { Client: pkg.Client, File: FileMod.default, PacketType: PacketTypeMod.default };
  }
  return cachedRuntime;
}

const MAX_READ_CHUNK = 64 * 1024;
const STATUS_LOGON_FAILURE = 0xc000006d;
const STATUS_ACCESS_DENIED = 0xc0000022;
const STATUS_OBJECT_NAME_NOT_FOUND = 0xc0000034;
const STATUS_OBJECT_PATH_NOT_FOUND = 0xc000003a;

export interface SmbConnectorOptions {
  host: string;
  port?: number;
  share: string;
  basePath?: string;
  authMode: 'guest' | 'per_user';
  defaultDomain?: string;
  connectTimeoutMs?: number;
  requestTimeoutMs?: number;
}

function smbStatus(err: unknown): number | undefined {
  return (err as { header?: { status?: number } })?.header?.status;
}

function isAuthFailure(err: unknown): boolean {
  const status = smbStatus(err);
  return status === STATUS_LOGON_FAILURE || status === STATUS_ACCESS_DENIED;
}

function isNotFound(err: unknown): boolean {
  const status = smbStatus(err);
  return status === STATUS_OBJECT_NAME_NOT_FOUND || status === STATUS_OBJECT_PATH_NOT_FOUND;
}

export class SmbConnector implements RemoteStorageConnector {
  readonly protocol = 'smb' as const;
  readonly authMode: 'none' | 'per_user';
  private readonly basePath: string;
  private readonly connectTimeoutMs: number;
  private readonly requestTimeoutMs: number;

  constructor(private readonly options: SmbConnectorOptions) {
    this.authMode = options.authMode === 'guest' ? 'none' : 'per_user';
    this.basePath = normalizeRemotePath(options.basePath ?? '');
    this.connectTimeoutMs = options.connectTimeoutMs ?? 4500;
    this.requestTimeoutMs = options.requestTimeoutMs ?? 12000;
  }

  private resolveSharePath(remotePath: string): string {
    const clean = normalizeRemotePath(remotePath);
    if (!this.basePath) return clean;
    return clean ? `${this.basePath}/${clean}` : this.basePath;
  }

  private resolveAuth(credentials?: RemoteCredentials): { domain: string; username: string; password: string } {
    if (this.options.authMode === 'guest') {
      return { domain: '', username: '', password: '' };
    }
    if (!credentials || !credentials.username) {
      throw new RemoteAuthError('NAS_CREDENTIALS_REQUIRED', '请先绑定您的 SMB 账号以访问此共享位置');
    }
    return {
      domain: credentials.domain ?? this.options.defaultDomain ?? '',
      username: credentials.username,
      password: credentials.password,
    };
  }

  private async openTree(credentials?: RemoteCredentials): Promise<{ client: Smb2ClientInstance; tree: Smb2Tree }> {
    const auth = this.resolveAuth(credentials);
    const { Client } = loadSmb2();
    const client = new Client(this.options.host, {
      port: this.options.port ?? 445,
      connectTimeout: this.connectTimeoutMs,
      requestTimeout: this.requestTimeoutMs,
    });
    try {
      const session = await client.authenticate(auth);
      const tree = await session.connectTree(this.options.share);
      return { client, tree };
    } catch (err) {
      await client.close().catch(() => {});
      if (isAuthFailure(err)) {
        throw new RemoteAuthError('NAS_AUTH_FAILED', 'SMB 账号或密码认证失败，请重新核对');
      }
      throw err;
    }
  }

  private async withTree<T>(credentials: RemoteCredentials | undefined, fn: (tree: Smb2Tree) => Promise<T>): Promise<T> {
    const { client, tree } = await this.openTree(credentials);
    try {
      return await fn(tree);
    } finally {
      await tree.disconnect().catch(() => {});
      await client.close().catch(() => {});
    }
  }

  private probeTcpPort(): Promise<boolean> {
    const port = this.options.port ?? 445;
    const timeoutMs = Math.min(2500, this.connectTimeoutMs);
    return new Promise((resolve) => {
      const socket = net.createConnection({ host: this.options.host, port });
      const done = (ok: boolean) => {
        socket.removeAllListeners();
        socket.destroy();
        resolve(ok);
      };
      socket.setTimeout(timeoutMs, () => done(false));
      socket.once('connect', () => done(true));
      socket.once('error', () => done(false));
    });
  }

  async probe(credentials?: RemoteCredentials): Promise<RemoteHealth> {
    if (this.authMode === 'per_user' && !credentials) {
      const reachable = await this.probeTcpPort();
      return reachable
        ? { status: 'online', connectionStatus: 'needs_credentials' }
        : { status: 'offline', connectionStatus: 'offline' };
    }
    try {
      await this.withTree(credentials, async (tree) => {
        await tree.readDirectory(this.basePath || '/');
      });
      return { status: 'online', connectionStatus: 'connected' };
    } catch (err) {
      if (err instanceof RemoteAuthError) {
        return { status: 'degraded', connectionStatus: 'auth_failed' };
      }
      return { status: 'offline', connectionStatus: 'offline' };
    }
  }

  async verifyCredentials(credentials: RemoteCredentials): Promise<VerifyCredentialsResult> {
    try {
      await this.withTree(credentials, async (tree) => {
        await tree.readDirectory(this.basePath || '/');
      });
      return { ok: true };
    } catch (err) {
      if (err instanceof RemoteAuthError) {
        return { ok: false, code: 'AUTH_FAILED', message: 'SMB 账号或密码验证失败，请核对用户名、域或密码。' };
      }
      return { ok: false, code: 'OFFLINE', message: '无法连接 SMB 服务器，请检查网络或共享配置。' };
    }
  }

  async listDirectory(remotePath: string, credentials?: RemoteCredentials): Promise<RemoteEntry[]> {
    const cleanRel = normalizeRemotePath(remotePath);
    const target = this.resolveSharePath(cleanRel);
    return this.withTree(credentials, async (tree) => {
      let raw: Smb2DirectoryEntry[];
      try {
        raw = await tree.readDirectory(target || '/');
      } catch (err) {
        if (isNotFound(err)) throw new StorageError('NOT_FOUND', 'Remote folder not found', 404);
        if (isAuthFailure(err)) throw new RemoteAuthError('NAS_AUTH_FAILED', 'SMB 访问权限不足或凭据已失效');
        throw new StorageError('MOUNT_UNAVAILABLE', 'Failed to read SMB directory', 503);
      }

      const entries: RemoteEntry[] = [];
      for (const item of raw) {
        const name = item.filename.replace(/^\.[\\/]+/, '').replace(/^.*[\\/]/, '');
        if (!name || name === '.' || name === '..' || name.startsWith('.')) continue;
        const entryPath = cleanRel ? `${cleanRel}/${name}` : name;
        const sizeBytes = item.type === 'File' ? Number(item.fileSize ?? 0n) : 0;
        const updatedAt = item.lastWriteTime instanceof Date && !Number.isNaN(item.lastWriteTime.getTime())
          ? item.lastWriteTime
          : new Date();
        entries.push({
          remotePath: entryPath,
          name,
          kind: item.type === 'Directory' ? 'folder' : 'file',
          sizeBytes,
          updatedAt,
          etag: `"smb-${sizeBytes}-${Math.trunc(updatedAt.getTime())}"`,
        });
      }
      return entries;
    });
  }

  async stat(remotePath: string, credentials?: RemoteCredentials): Promise<RemoteStatResult> {
    const cleanRel = normalizeRemotePath(remotePath);
    if (!cleanRel) {
      return { exists: true, kind: 'folder', sizeBytes: 0, updatedAt: new Date(), etag: null };
    }
    const lastSlash = cleanRel.lastIndexOf('/');
    const parent = lastSlash >= 0 ? cleanRel.slice(0, lastSlash) : '';
    const name = lastSlash >= 0 ? cleanRel.slice(lastSlash + 1) : cleanRel;
    try {
      const siblings = await this.listDirectory(parent, credentials);
      const found = siblings.find((item) => item.name === name);
      if (!found) {
        return { exists: false, kind: 'file', sizeBytes: 0, updatedAt: new Date(0), etag: null };
      }
      return {
        exists: true,
        kind: found.kind,
        sizeBytes: found.sizeBytes,
        updatedAt: found.updatedAt,
        etag: found.etag,
      };
    } catch (err) {
      if (err instanceof StorageError && err.code === 'NOT_FOUND') {
        return { exists: false, kind: 'file', sizeBytes: 0, updatedAt: new Date(0), etag: null };
      }
      throw err;
    }
  }

  async openReadStream(
    remotePath: string,
    range?: ByteRangeRequest,
    credentials?: RemoteCredentials
  ): Promise<ReadStreamResult> {
    const target = this.resolveSharePath(remotePath);
    if (!target) throw new StorageError('NOT_FOUND', 'Target is a directory', 400);

    const { File, PacketType } = loadSmb2();
    const { client, tree } = await this.openTree(credentials);
    const file = new File(tree);

    try {
      await file.open(target);
      const totalSize = Number(file.fileSize ?? 0n);

      let start = 0;
      let end = Math.max(0, totalSize - 1);
      let isPartial = false;

      if (range) {
        if (totalSize === 0 || range.start < 0 || range.start >= totalSize || range.end < range.start) {
          throw new StorageError('INVALID_RANGE', 'Requested byte range is not satisfiable', 416);
        }
        start = range.start;
        end = Math.min(range.end, totalSize - 1);
        isPartial = true;
      }

      const cleanup = async () => {
        await file.close().catch(() => {});
        await tree.disconnect().catch(() => {});
        await client.close().catch(() => {});
      };

      const byteCount = totalSize === 0 ? 0 : end - start + 1;
      const stream = Readable.from((async function* readRange() {
        try {
          let offset = start;
          let remaining = byteCount;
          while (remaining > 0) {
            const length = Math.min(MAX_READ_CHUNK, remaining);
            const lengthBuffer = Buffer.alloc(4);
            lengthBuffer.writeInt32LE(length, 0);
            const offsetBuffer = Buffer.alloc(8);
            offsetBuffer.writeBigUInt64LE(BigInt(offset));
            const response = await tree.request(
              { type: PacketType.Read },
              { fileId: file._id, length: lengthBuffer, offset: offsetBuffer }
            );
            const chunk = response.body.buffer;
            if (!chunk.byteLength) break;
            yield chunk;
            offset += chunk.byteLength;
            remaining -= chunk.byteLength;
          }
        } finally {
          await cleanup();
        }
      })());

      stream.once('close', () => { void cleanup(); });

      return { stream, totalSize, start, end, isPartial };
    } catch (err) {
      await file.close().catch(() => {});
      await tree.disconnect().catch(() => {});
      await client.close().catch(() => {});
      if (err instanceof StorageError || err instanceof RemoteAuthError) throw err;
      if (isNotFound(err)) throw new StorageError('NOT_FOUND', 'SMB file not found', 404);
      if (isAuthFailure(err)) throw new RemoteAuthError('NAS_AUTH_FAILED', 'SMB 文件访问权限不足');
      throw new StorageError('MOUNT_UNAVAILABLE', 'Failed to read SMB file', 503);
    }
  }
}
