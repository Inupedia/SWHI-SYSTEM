import path from 'node:path';
import type { ByteRangeRequest, ReadStreamResult } from '../adapter.js';
import { StorageError } from '../adapter.js';

export interface RemoteCredentials {
  username: string;
  password: string;
  domain?: string;
}

export interface RemoteEntry {
  remotePath: string;
  name: string;
  kind: 'file' | 'folder';
  sizeBytes: number;
  updatedAt: Date;
  etag: string | null;
}

export interface RemoteStatResult {
  exists: boolean;
  kind: 'file' | 'folder';
  sizeBytes: number;
  updatedAt: Date;
  etag: string | null;
}

export interface RemoteHealth {
  status: 'online' | 'degraded' | 'offline';
  connectionStatus: 'connected' | 'needs_credentials' | 'auth_failed' | 'offline';
  capacityBytes?: number;
  availableBytes?: number;
}

export interface VerifyCredentialsResult {
  ok: boolean;
  code?: 'AUTH_FAILED' | 'OFFLINE' | 'UNAVAILABLE';
  message?: string;
  capacityBytes?: number;
  availableBytes?: number;
}

export class RemoteAuthError extends Error {
  readonly code: 'NAS_CREDENTIALS_REQUIRED' | 'NAS_AUTH_FAILED';
  readonly statusCode: number;

  constructor(code: 'NAS_CREDENTIALS_REQUIRED' | 'NAS_AUTH_FAILED', message: string) {
    super(message);
    this.name = 'RemoteAuthError';
    this.code = code;
    this.statusCode = 401;
  }
}

export interface RemoteStorageConnector {
  readonly protocol: 'smb' | 'synology';
  readonly authMode: 'none' | 'per_user';
  probe(credentials?: RemoteCredentials, signal?: AbortSignal): Promise<RemoteHealth>;
  verifyCredentials(credentials: RemoteCredentials, signal?: AbortSignal): Promise<VerifyCredentialsResult>;
  listDirectory(remotePath: string, credentials?: RemoteCredentials, signal?: AbortSignal): Promise<RemoteEntry[]>;
  stat(remotePath: string, credentials?: RemoteCredentials, signal?: AbortSignal): Promise<RemoteStatResult>;
  openReadStream(
    remotePath: string,
    range?: ByteRangeRequest,
    credentials?: RemoteCredentials,
    signal?: AbortSignal
  ): Promise<ReadStreamResult>;
  disconnectSession?(credentials: RemoteCredentials): Promise<void>;
}

/**
 * Normalizes a remote POSIX-style relative path ("/A/B" -> "A/B", "" or "/" -> "")
 * and rejects traversal (".."), null bytes, or Windows drive letters.
 */
export function normalizeRemotePath(input: string): string {
  if (!input) return '';
  if (input.includes('\0') || /^[a-zA-Z]:/.test(input)) {
    throw new StorageError('PATH_TRAVERSAL', 'Invalid remote path', 400);
  }
  const slashes = input.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
  if (!slashes) return '';
  const segments = slashes.split('/').filter(Boolean);
  for (const seg of segments) {
    if (seg === '.' || seg === '..') {
      throw new StorageError('PATH_TRAVERSAL', 'Remote path traversal rejected', 400);
    }
  }
  return path.posix.join(...segments);
}
