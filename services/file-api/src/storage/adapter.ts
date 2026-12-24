import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { inspectStorageRoot, isMountPoint, type StorageHealth } from './health.js';
import {
  completePosixMultipartUpload,
  externalStatFingerprint,
  externalStatIdentity,
  resolveJailedPath,
  resolvePosixMultipartSessionDir,
  scanExternalDirectoryEntries,
  scanExternalDirectoryTree,
  uploadPosixMultipartPartStream,
  verifyPosixMultipartPartsPresent,
} from './posix-multipart.js';

export interface StoredObjectResult {
  storageKey: string;
  sizeBytes: number;
  sha256: string | null;
  etag: string;
}

export interface ByteRangeRequest {
  start: number;
  end: number;
}

export interface ReadStreamResult {
  stream: Readable;
  totalSize: number;
  start: number;
  end: number;
  isPartial: boolean;
}

export interface StorageStatResult {
  exists: boolean;
  sizeBytes: number;
  mtimeMs: number;
  fingerprint: string;
}

export interface ScannedExternalEntry {
  relativePath: string;
  parentRelativePath: string | null;
  name: string;
  kind: 'file' | 'folder';
  sizeBytes: number;
  fingerprint: string;
  identity: string;
}

interface ExternalFileRevision {
  fingerprint: string;
  identity: string | null;
}

export interface MultipartPartMetadata {
  partIndex: number;
  sizeBytes: number;
  sha256: string;
  etag: string | null;
  tempKey: string | null;
}

export interface UploadPartStreamInput {
  uploadId: string;
  storageKey: string;
  storageUploadId?: string | null;
  partIndex: number;
  source: Readable;
  maxBytes: number;
  expectedSize?: number;
  signal?: AbortSignal;
}

export interface UploadedPartResult {
  sizeBytes: number;
  sha256: string;
  etag: string;
  tempKey: string;
}

export interface CompleteMultipartUploadInput {
  uploadId: string;
  objectId: string;
  storageKey: string;
  storageUploadId?: string | null;
  parts: MultipartPartMetadata[];
  totalSize: number;
}

export interface StorageAdapter {
  readonly mode: 'managed' | 'external_ro';
  readonly readOnly: boolean;
  ensureReady(): Promise<void>;
  health(): Promise<StorageHealth>;
  putStream(source: Readable, maxBytes: number, id?: string): Promise<StoredObjectResult>;
  putBuffer(buffer: Buffer): Promise<StoredObjectResult>;
  stat(storageKey: string): Promise<StorageStatResult>;
  openReadStream(
    storageKey: string,
    range?: ByteRangeRequest,
    expected?: ExternalFileRevision
  ): Promise<ReadStreamResult>;
  deleteObject(storageKey: string): Promise<void>;
}

export interface ManagedStorageAdapter extends StorageAdapter {
  readonly mode: 'managed';
  readonly readOnly: false;
  readonly backendKind: 'posix' | 's3' | 'wg_oss';
  putUploadChunk(id: string, offset: number, bytes: Buffer): Promise<void>;
  readResumableUpload(id: string): Readable;
  hasResumableUpload(id: string, expectedBytes: number): Promise<boolean>;
  removeResumableUpload(id: string): Promise<void>;
  discardUpload(id: string): Promise<void>;
  initMultipartUpload(
    uploadId: string,
    objectId: string,
    mimeType: string
  ): Promise<{ storageUploadId: string | null; storageKey: string }>;
  uploadPartStream(input: UploadPartStreamInput): Promise<UploadedPartResult>;
  verifyMultipartPartsPresent(
    uploadId: string,
    storageKey: string,
    storageUploadId: string | null,
    parts: Array<{ partIndex: number; sizeBytes: number; tempKey: string | null }>
  ): Promise<boolean>;
  completeMultipartUpload(input: CompleteMultipartUploadInput): Promise<StoredObjectResult>;
  abortMultipartUpload(
    uploadId: string,
    storageKey?: string | null,
    storageUploadId?: string | null
  ): Promise<void>;
}

export class StorageError extends Error {
  readonly code:
    | 'READ_ONLY_MOUNT'
    | 'PATH_TRAVERSAL'
    | 'NOT_FOUND'
    | 'PAYLOAD_TOO_LARGE' | 'QUOTA_EXCEEDED'
    | 'INVALID_RANGE'
    | 'RESOURCE_CHANGED'
    | 'CONFLICT'
    | 'EDIT_LOCKED'
    | 'EDIT_LOCK_TOKEN_REQUIRED'
    | 'MOUNT_UNAVAILABLE'
    | 'SIZE_MISMATCH'
    | 'UPLOAD_ABORTED'
    | 'STORAGE_TIMEOUT'
    | 'BLOB_DESTROYED'
    | 'STORAGE_ERROR';
  readonly statusCode: number;

  constructor(code: StorageError['code'], message: string, statusCode: number) {
    super(message);
    this.name = 'StorageError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * SWHI-Managed read-write POSIX object store (OpenCloud/SFTPGo decomposed layout).
 * Stores immutable sharded objects under `<root>/objects/<aa>/<uuid>` with atomic temp-file writes
 * and streaming SHA-256 verification. Can be swapped for an S3StorageAdapter with zero API changes.
 */
export class ManagedPosixStorageAdapter implements ManagedStorageAdapter {
  readonly mode = 'managed' as const;
  readonly readOnly = false as const;
  readonly backendKind = 'posix' as const;
  private readonly objectsDir: string;
  private readonly tmpDir: string;
  private readonly multipartDir: string;

  constructor(private readonly rootDir: string) {
    this.objectsDir = path.join(rootDir, 'objects');
    this.tmpDir = path.join(rootDir, 'tmp');
    this.multipartDir = path.join(this.tmpDir, 'multipart');
  }

  health(): Promise<StorageHealth> {
    return inspectStorageRoot(this.rootDir, true, false);
  }

  async ensureReady(): Promise<void> {
    await fsp.mkdir(this.objectsDir, { recursive: true });
    await fsp.mkdir(this.tmpDir, { recursive: true });
    await fsp.mkdir(this.multipartDir, { recursive: true });
  }

  async putStream(
    source: Readable,
    maxBytes: number,
    id: string = randomUUID()
  ): Promise<StoredObjectResult> {
    await this.ensureReady();
    const shard = id.slice(0, 2);
    const tmpPath = path.join(this.tmpDir, `${id}.part`);
    const shardDir = path.join(this.objectsDir, shard);
    await fsp.mkdir(shardDir, { recursive: true });
    const finalPath = path.join(shardDir, id);

    const hash = createHash('sha256');
    let sizeBytes = 0;

    const meter = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        sizeBytes += chunk.byteLength;
        if (sizeBytes > maxBytes) {
          done(new StorageError('PAYLOAD_TOO_LARGE', 'File exceeds maximum upload size', 413));
          return;
        }
        hash.update(chunk);
        done(null, chunk);
      },
    });
    try {
      await pipeline(source, meter, fs.createWriteStream(tmpPath, { flags: 'wx' }));
      await fsp.rename(tmpPath, finalPath);
      const sha256 = hash.digest('hex');
      const storageKey = `objects/${shard}/${id}`;
      return {
        storageKey,
        sizeBytes,
        sha256,
        etag: `"${sha256.slice(0, 24)}-${sizeBytes}"`,
      };
    } catch (err) {
      await fsp.unlink(tmpPath).catch(() => {});
      throw err;
    }
  }

  async putUploadChunk(id: string, offset: number, bytes: Buffer): Promise<void> {
    const file = await fsp.open(path.join(this.tmpDir, `${id}.resume`), 'a+');
    try {
      if ((await file.stat()).size < offset) throw new Error('Resumable upload data is unavailable');
      await file.truncate(offset);
      await file.writeFile(bytes);
      await file.sync();
    } finally {
      await file.close();
    }
  }

  readResumableUpload(id: string): Readable {
    return fs.createReadStream(path.join(this.tmpDir, `${id}.resume`));
  }

  async hasResumableUpload(id: string, expectedBytes: number): Promise<boolean> {
    if (expectedBytes === 0) return true;
    try {
      const st = await fsp.stat(path.join(this.tmpDir, `${id}.resume`));
      return st.isFile() && st.size >= expectedBytes;
    } catch {
      return false;
    }
  }

  async removeResumableUpload(id: string): Promise<void> {
    await fsp.rm(path.join(this.tmpDir, `${id}.resume`), { force: true });
    await fsp.rm(path.join(this.multipartDir, id), { recursive: true, force: true });
  }

  async discardUpload(id: string): Promise<void> {
    await fsp.rm(path.join(this.tmpDir, `${id}.part`), { force: true });
    await this.deleteObject(`objects/${id.slice(0, 2)}/${id}`);
  }

  async initMultipartUpload(
    uploadId: string,
    objectId: string,
    _mimeType: string
  ): Promise<{ storageUploadId: string | null; storageKey: string }> {
    await this.ensureReady();
    const sessionDir = resolvePosixMultipartSessionDir(this.multipartDir, uploadId);
    await fsp.mkdir(sessionDir, { recursive: true });
    const shard = objectId.slice(0, 2);
    return {
      storageUploadId: null,
      storageKey: `objects/${shard}/${objectId}`,
    };
  }

  async uploadPartStream(input: UploadPartStreamInput): Promise<UploadedPartResult> {
    await this.ensureReady();
    return uploadPosixMultipartPartStream(this.multipartDir, input);
  }

  verifyMultipartPartsPresent(
    uploadId: string,
    _storageKey: string,
    _storageUploadId: string | null,
    parts: Array<{ partIndex: number; sizeBytes: number; tempKey: string | null }>
  ): Promise<boolean> {
    return verifyPosixMultipartPartsPresent(this.multipartDir, uploadId, parts);
  }

  async completeMultipartUpload(input: CompleteMultipartUploadInput): Promise<StoredObjectResult> {
    await this.ensureReady();
    return completePosixMultipartUpload(
      { objectsDir: this.objectsDir, tmpDir: this.tmpDir, multipartDir: this.multipartDir },
      input
    );
  }

  async abortMultipartUpload(uploadId: string): Promise<void> {
    await fsp.rm(resolvePosixMultipartSessionDir(this.multipartDir, uploadId), {
      recursive: true,
      force: true,
    });
  }

  async putBuffer(buffer: Buffer): Promise<StoredObjectResult> {
    await this.ensureReady();
    const id = randomUUID();
    const shard = id.slice(0, 2);
    const shardDir = path.join(this.objectsDir, shard);
    await fsp.mkdir(shardDir, { recursive: true });
    const finalPath = path.join(shardDir, id);
    const tmpPath = path.join(this.tmpDir, `${id}.part`);
    await fsp.writeFile(tmpPath, buffer);
    await fsp.rename(tmpPath, finalPath);
    const sha256 = createHash('sha256').update(buffer).digest('hex');
    return {
      storageKey: `objects/${shard}/${id}`,
      sizeBytes: buffer.byteLength,
      sha256,
      etag: `"${sha256.slice(0, 24)}-${buffer.byteLength}"`,
    };
  }

  async stat(storageKey: string): Promise<StorageStatResult> {
    try {
      const fullPath = await resolveJailedPath(this.rootDir, storageKey);
      const st = await fsp.stat(fullPath);
      return {
        exists: st.isFile(),
        sizeBytes: st.size,
        mtimeMs: st.mtimeMs,
        fingerprint: `${st.dev}:${st.ino}:${st.size}:${Math.trunc(st.mtimeMs)}`,
      };
    } catch (err) {
      if (err instanceof StorageError && err.code === 'NOT_FOUND') {
        return { exists: false, sizeBytes: 0, mtimeMs: 0, fingerprint: '' };
      }
      throw err;
    }
  }

  async openReadStream(storageKey: string, range?: ByteRangeRequest): Promise<ReadStreamResult> {
    const fullPath = await resolveJailedPath(this.rootDir, storageKey);
    const st = await fsp.stat(fullPath);
    if (!st.isFile()) {
      throw new StorageError('NOT_FOUND', 'Target is not a readable file', 404);
    }
    const totalSize = st.size;
    if (!range) {
      return {
        stream: fs.createReadStream(fullPath),
        totalSize,
        start: 0,
        end: Math.max(0, totalSize - 1),
        isPartial: false,
      };
    }
    if (range.start < 0 || range.start >= totalSize || range.end < range.start) {
      throw new StorageError('INVALID_RANGE', 'Requested byte range is not satisfiable', 416);
    }
    const clampedEnd = Math.min(range.end, totalSize - 1);
    return {
      stream: fs.createReadStream(fullPath, { start: range.start, end: clampedEnd }),
      totalSize,
      start: range.start,
      end: clampedEnd,
      isPartial: true,
    };
  }

  async deleteObject(storageKey: string): Promise<void> {
    try {
      const fullPath = await resolveJailedPath(this.rootDir, storageKey);
      await fsp.rm(fullPath, { force: true });
    } catch (err) {
      if (err instanceof StorageError && err.code === 'NOT_FOUND') return;
      throw err;
    }
  }
}

/**
 * External Read-Only Mounted Directory Adapter (Nextcloud External Storage model for Enterprise NAS).
 * Never allows writes/deletes; tracks stable inode/mtime fingerprints so external moves/deletes
 * are detected honestly as `missing`.
 */
export class MountedDirectoryAdapter implements StorageAdapter {
  readonly mode = 'external_ro' as const;
  readonly readOnly = true;

  constructor(private readonly rootDir: string, private readonly requireMount = false) {}

  health(): Promise<StorageHealth> {
    return inspectStorageRoot(this.rootDir, false, this.requireMount);
  }

  private async checkedRoot(): Promise<string> {
    const root = await fsp.realpath(this.rootDir);
    if (this.requireMount && !(await isMountPoint(root))) {
      throw new StorageError('MOUNT_UNAVAILABLE', 'External mount is offline', 503);
    }
    return root;
  }

  async ensureReady(): Promise<void> {
    await fsp.mkdir(this.rootDir, { recursive: true });
  }

  async putStream(_source: Readable, _maxBytes: number): Promise<StoredObjectResult> {
    throw new StorageError('READ_ONLY_MOUNT', 'External NAS mount is read-only', 403);
  }

  async putBuffer(_buffer: Buffer): Promise<StoredObjectResult> {
    throw new StorageError('READ_ONLY_MOUNT', 'External NAS mount is read-only', 403);
  }

  async deleteObject(_storageKey: string): Promise<void> {
    throw new StorageError('READ_ONLY_MOUNT', 'External NAS mount is read-only', 403);
  }

  async stat(storageKey: string): Promise<StorageStatResult> {
    try {
      const fullPath = await resolveJailedPath(await this.checkedRoot(), storageKey);
      const st = await fsp.stat(fullPath);
      return {
        exists: st.isFile() || st.isDirectory(),
        sizeBytes: st.isFile() ? st.size : 0,
        mtimeMs: st.mtimeMs,
        fingerprint: `${st.dev}:${st.ino}:${st.size}:${Math.trunc(st.mtimeMs)}`,
      };
    } catch (err) {
      if (err instanceof StorageError && err.code === 'NOT_FOUND') {
        return { exists: false, sizeBytes: 0, mtimeMs: 0, fingerprint: '' };
      }
      throw err;
    }
  }

  async openReadStream(
    storageKey: string,
    range?: ByteRangeRequest,
    expected?: ExternalFileRevision
  ): Promise<ReadStreamResult> {
    const fullPath = await resolveJailedPath(await this.checkedRoot(), storageKey);
    const file = await fsp.open(fullPath, 'r');
    try {
      const st = await file.stat();
      if (!st.isFile()) {
        throw new StorageError('NOT_FOUND', 'External file is missing or not a file', 404);
      }
      if (
        expected &&
        (externalStatFingerprint(st) !== expected.fingerprint ||
          (expected.identity !== null && externalStatIdentity(st) !== expected.identity))
      ) {
        throw new StorageError(
          'RESOURCE_CHANGED',
          'External file changed. Refresh the mount index.',
          409
        );
      }
      const totalSize = st.size;
      if (!range) {
        return {
          stream: file.createReadStream(),
          totalSize,
          start: 0,
          end: Math.max(0, totalSize - 1),
          isPartial: false,
        };
      }
      if (range.start < 0 || range.start >= totalSize || range.end < range.start) {
        throw new StorageError('INVALID_RANGE', 'Requested byte range is not satisfiable', 416);
      }
      const end = Math.min(range.end, totalSize - 1);
      return {
        stream: file.createReadStream({ start: range.start, end }),
        totalSize,
        start: range.start,
        end,
        isPartial: true,
      };
    } catch (err) {
      await file.close();
      throw err;
    }
  }

  async rootIdentity(): Promise<string> {
    return externalStatIdentity(await fsp.stat(await this.checkedRoot()));
  }

  async *scanEntries(): AsyncGenerator<ScannedExternalEntry> {
    yield* scanExternalDirectoryEntries(await this.checkedRoot());
  }

  async scanTree(
    maxEntries = 2000
  ): Promise<{ entries: ScannedExternalEntry[]; complete: boolean }> {
    return scanExternalDirectoryTree(await this.checkedRoot(), maxEntries);
  }
}

export function parseHttpRangeHeader(
  headerValue: string | undefined,
  totalSize: number
): ByteRangeRequest | null | 'invalid' {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!trimmed.startsWith('bytes=')) return 'invalid';
  const rangePart = trimmed.slice('bytes='.length).split(',')[0]?.trim() ?? '';
  const match = rangePart.match(/^(\d*)-(\d*)$/);
  if (!match) return 'invalid';
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return 'invalid';

  if (totalSize === 0) return 'invalid';

  if (!rawStart && rawEnd) {
    const suffix = Number(rawEnd);
    if (!Number.isFinite(suffix) || suffix <= 0) return 'invalid';
    return {
      start: Math.max(0, totalSize - suffix),
      end: totalSize - 1,
    };
  }

  const start = Number(rawStart);
  const end = rawEnd ? Number(rawEnd) : totalSize - 1;
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    start >= totalSize ||
    end < start
  ) {
    return 'invalid';
  }
  return { start, end: Math.min(end, totalSize - 1) };
}
