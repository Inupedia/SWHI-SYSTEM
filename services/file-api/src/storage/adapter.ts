import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Stats } from 'node:fs';

import { resolveInsideRoot } from '@swhi/file-service-core';
import { inspectStorageRoot, isMountPoint, type StorageHealth } from './health.js';

export interface StoredObjectResult {
  storageKey: string;
  sizeBytes: number;
  sha256: string;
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
  openReadStream(storageKey: string, range?: ByteRangeRequest, expected?: ExternalFileRevision): Promise<ReadStreamResult>;
  deleteObject(storageKey: string): Promise<void>;
}

export interface ManagedStorageAdapter extends StorageAdapter {
  readonly mode: 'managed';
  readonly readOnly: false;
  readonly backendKind: 'posix' | 's3';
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
  abortMultipartUpload(uploadId: string, storageKey?: string | null, storageUploadId?: string | null): Promise<void>;
}

export class StorageError extends Error {
  readonly code:
    | 'READ_ONLY_MOUNT'
    | 'PATH_TRAVERSAL'
    | 'NOT_FOUND'
    | 'PAYLOAD_TOO_LARGE'
    | 'INVALID_RANGE'
    | 'RESOURCE_CHANGED'
    | 'CONFLICT'
    | 'MOUNT_UNAVAILABLE'
    | 'SIZE_MISMATCH'
    | 'UPLOAD_ABORTED'
    | 'STORAGE_ERROR';
  readonly statusCode: number;

  constructor(
    code:
      | 'READ_ONLY_MOUNT'
      | 'PATH_TRAVERSAL'
      | 'NOT_FOUND'
      | 'PAYLOAD_TOO_LARGE'
      | 'INVALID_RANGE'
      | 'RESOURCE_CHANGED'
      | 'CONFLICT'
      | 'MOUNT_UNAVAILABLE'
      | 'SIZE_MISMATCH'
      | 'UPLOAD_ABORTED'
      | 'STORAGE_ERROR',
    message: string,
    statusCode: number
  ) {
    super(message);
    this.name = 'StorageError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * Resolves a relative storage key safely inside `rootDir` and enforces canonical `realpath` jail
 * so neither `..` traversal nor symlinks can ever escape the configured storage root.
 */
async function resolveJailedPath(rootDir: string, relativeKey: string): Promise<string> {
  if (!relativeKey || relativeKey.includes('\0') || path.isAbsolute(relativeKey)) {
    throw new StorageError('PATH_TRAVERSAL', 'Invalid storage key', 400);
  }
  const normalized = path.posix.normalize(relativeKey.replace(/\\/g, '/'));
  if (normalized === '..' || normalized.startsWith('../') || normalized.includes('/../')) {
    throw new StorageError('PATH_TRAVERSAL', 'Path traversal rejected', 400);
  }
  // Shared sync jail (file-service-core) before realpath — single authority for escape checks.
  try {
    resolveInsideRoot(rootDir, normalized);
  } catch {
    throw new StorageError('PATH_TRAVERSAL', 'Path traversal rejected', 400);
  }
  const canonicalRoot = await fsp.realpath(rootDir);
  const candidate = path.resolve(canonicalRoot, normalized);
  if (candidate !== canonicalRoot && !candidate.startsWith(canonicalRoot + path.sep)) {
    throw new StorageError('PATH_TRAVERSAL', 'Resolved path escapes storage root', 400);
  }
  try {
    const canonicalTarget = await fsp.realpath(candidate);
    if (canonicalTarget !== canonicalRoot && !canonicalTarget.startsWith(canonicalRoot + path.sep)) {
      throw new StorageError('PATH_TRAVERSAL', 'Symlink target escapes storage root', 403);
    }
    return canonicalTarget;
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      throw new StorageError('NOT_FOUND', 'Stored file object is missing or moved', 404);
    }
    throw err;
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

  async putStream(source: Readable, maxBytes: number, id: string = randomUUID()): Promise<StoredObjectResult> {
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
      // A previous write may have landed on disk before its database transaction committed.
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

  private multipartSessionDir(uploadId: string): string {
    if (!/^[a-zA-Z0-9_-]{8,128}$/.test(uploadId)) {
      throw new StorageError('PATH_TRAVERSAL', 'Invalid upload session identifier', 400);
    }
    return path.join(this.multipartDir, uploadId);
  }

  async initMultipartUpload(
    uploadId: string,
    objectId: string,
    _mimeType: string
  ): Promise<{ storageUploadId: string | null; storageKey: string }> {
    await this.ensureReady();
    const sessionDir = this.multipartSessionDir(uploadId);
    await fsp.mkdir(sessionDir, { recursive: true });
    const shard = objectId.slice(0, 2);
    return {
      storageUploadId: null,
      storageKey: `objects/${shard}/${objectId}`,
    };
  }

  async uploadPartStream(input: UploadPartStreamInput): Promise<UploadedPartResult> {
    await this.ensureReady();
    const sessionDir = this.multipartSessionDir(input.uploadId);
    await fsp.mkdir(sessionDir, { recursive: true });
    const partFilename = `part-${String(input.partIndex).padStart(8, '0')}`;
    const finalPartPath = path.join(sessionDir, partFilename);
    const tmpPartPath = path.join(sessionDir, `${partFilename}.${randomUUID()}.tmp`);

    const hash = createHash('sha256');
    let sizeBytes = 0;

    const meter = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        sizeBytes += chunk.byteLength;
        if (sizeBytes > input.maxBytes) {
          done(new StorageError('PAYLOAD_TOO_LARGE', 'Upload part exceeds maximum part size', 413));
          return;
        }
        hash.update(chunk);
        done(null, chunk);
      },
    });

    const writeStream = fs.createWriteStream(tmpPartPath, { flags: 'wx' });
    const onAbort = () => {
      const abortErr = new StorageError('UPLOAD_ABORTED', 'Part upload aborted by client', 499);
      input.source.destroy(abortErr);
      meter.destroy(abortErr);
      writeStream.destroy(abortErr);
    };
    if (input.signal?.aborted) {
      onAbort();
    } else if (input.signal) {
      input.signal.addEventListener('abort', onAbort, { once: true });
    }

    try {
      await pipeline(input.source, meter, writeStream);
      if (input.expectedSize !== undefined && sizeBytes !== input.expectedSize) {
        throw new StorageError(
          'SIZE_MISMATCH',
          `Part ${input.partIndex} size mismatch (expected ${input.expectedSize} bytes, received ${sizeBytes})`,
          400
        );
      }
      await fsp.rename(tmpPartPath, finalPartPath);
      const sha256 = hash.digest('hex');
      return {
        sizeBytes,
        sha256,
        etag: `"${sha256.slice(0, 24)}-${sizeBytes}"`,
        tempKey: partFilename,
      };
    } catch (err) {
      await fsp.rm(tmpPartPath, { force: true }).catch(() => {});
      throw err;
    } finally {
      input.signal?.removeEventListener('abort', onAbort);
    }
  }

  async verifyMultipartPartsPresent(
    uploadId: string,
    _storageKey: string,
    _storageUploadId: string | null,
    parts: Array<{ partIndex: number; sizeBytes: number; tempKey: string | null }>
  ): Promise<boolean> {
    if (parts.length === 0) return true;
    const sessionDir = this.multipartSessionDir(uploadId);
    for (const part of parts) {
      const filename = part.tempKey ?? `part-${String(part.partIndex).padStart(8, '0')}`;
      if (filename.includes('/') || filename.includes('\\') || filename.includes('..')) {
        return false;
      }
      try {
        const st = await fsp.stat(path.join(sessionDir, filename));
        if (!st.isFile() || st.size !== part.sizeBytes) return false;
      } catch {
        return false;
      }
    }
    return true;
  }

  async completeMultipartUpload(input: CompleteMultipartUploadInput): Promise<StoredObjectResult> {
    await this.ensureReady();
    const shard = input.objectId.slice(0, 2);
    const shardDir = path.join(this.objectsDir, shard);
    await fsp.mkdir(shardDir, { recursive: true });
    const finalPath = path.join(shardDir, input.objectId);
    const tmpPath = path.join(this.tmpDir, `${input.objectId}.part`);
    const storageKey = `objects/${shard}/${input.objectId}`;

    const hash = createHash('sha256');
    let assembledBytes = 0;

    try {
      if (input.totalSize === 0) {
        await fsp.writeFile(tmpPath, Buffer.alloc(0), { flag: 'wx' });
      } else {
        const sortedParts = [...input.parts].sort((a, b) => a.partIndex - b.partIndex);
        const sessionDir = this.multipartSessionDir(input.uploadId);
        const out = fs.createWriteStream(tmpPath, { flags: 'wx' });

        try {
          for (const part of sortedParts) {
            const filename = part.tempKey ?? `part-${String(part.partIndex).padStart(8, '0')}`;
            if (filename.includes('/') || filename.includes('\\') || filename.includes('..')) {
              throw new StorageError('PATH_TRAVERSAL', 'Invalid multipart part key', 400);
            }
            const partPath = path.join(sessionDir, filename);
            const partStat = await fsp.stat(partPath).catch(() => null);
            if (!partStat?.isFile() || partStat.size !== part.sizeBytes) {
              throw new StorageError('CONFLICT', `Upload part ${part.partIndex} is missing or corrupted`, 409);
            }
            await new Promise<void>((resolve, reject) => {
              const src = fs.createReadStream(partPath);
              src.on('data', (chunk: string | Buffer) => {
                const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
                assembledBytes += buf.byteLength;
                hash.update(buf);
                if (!out.write(buf)) {
                  src.pause();
                  out.once('drain', () => src.resume());
                }
              });
              src.once('error', reject);
              out.once('error', reject);
              src.once('end', () => {
                out.removeListener('error', reject);
                resolve();
              });
            });
          }

          await new Promise<void>((resolve, reject) => {
            out.once('error', reject);
            out.end(() => resolve());
          });
        } catch (err) {
          out.destroy();
          throw err;
        }
      }

      if (assembledBytes !== input.totalSize) {
        throw new StorageError(
          'SIZE_MISMATCH',
          `Assembled file size ${assembledBytes} does not match expected ${input.totalSize}`,
          409
        );
      }

      await fsp.rename(tmpPath, finalPath);
      const sha256 = hash.digest('hex');
      return {
        storageKey,
        sizeBytes: assembledBytes,
        sha256,
        etag: `"${sha256.slice(0, 24)}-${assembledBytes}"`,
      };
    } catch (err) {
      await fsp.rm(tmpPath, { force: true }).catch(() => {});
      throw err;
    }
  }

  async abortMultipartUpload(uploadId: string): Promise<void> {
    await fsp.rm(this.multipartSessionDir(uploadId), { recursive: true, force: true });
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

function externalFingerprint(st: Stats): string {
  return `${st.dev}:${st.ino}:${st.isDirectory() ? 'dir' : st.size}:${Math.trunc(st.mtimeMs)}`;
}

function externalIdentity(st: Stats): string {
  return `${st.dev}:${st.ino}:${st.birthtimeMs}`;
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
    storageKey: string, range?: ByteRangeRequest, expected?: ExternalFileRevision
  ): Promise<ReadStreamResult> {
    const fullPath = await resolveJailedPath(await this.checkedRoot(), storageKey);
    const file = await fsp.open(fullPath, 'r');
    try {
      const st = await file.stat();
      if (!st.isFile()) {
        throw new StorageError('NOT_FOUND', 'External file is missing or not a file', 404);
      }
      if (expected && (externalFingerprint(st) !== expected.fingerprint ||
          (expected.identity !== null && externalIdentity(st) !== expected.identity))) {
        throw new StorageError('RESOURCE_CHANGED', 'External file changed. Refresh the mount index.', 409);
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
    return externalIdentity(await fsp.stat(await this.checkedRoot()));
  }

  async *scanEntries(): AsyncGenerator<ScannedExternalEntry> {
    const root = await this.checkedRoot();
    const identity = await this.rootIdentity();
    async function* walk(directory: string, parent: string | null): AsyncGenerator<ScannedExternalEntry> {
      if (await fsp.realpath(directory) !== directory) throw new Error('External directory changed during scan');
      const entries = await fsp.opendir(directory);
      for await (const child of entries) {
        if (child.name.startsWith('.') || (!child.isDirectory() && !child.isFile())) continue;
        const absolutePath = path.join(directory, child.name);
        const stat = await fsp.lstat(absolutePath);
        if (child.isDirectory() !== stat.isDirectory() || child.isFile() !== stat.isFile()) {
          throw new Error('External directory changed during scan');
        }
        const relativePath = parent ? `${parent}/${child.name}` : child.name;
        yield {
          relativePath,
          parentRelativePath: parent,
          name: child.name,
          kind: stat.isDirectory() ? 'folder' : 'file',
          sizeBytes: stat.isFile() ? stat.size : 0,
          fingerprint: externalFingerprint(stat),
          identity: externalIdentity(stat),
        };
        if (stat.isDirectory()) yield* walk(absolutePath, relativePath);
      }
    }

    yield* walk(root, null);
    if (await this.rootIdentity() !== identity) throw new Error('External mount changed during scan');
  }

  async scanTree(maxEntries = 2000): Promise<{ entries: ScannedExternalEntry[]; complete: boolean }> {
    const root = await this.checkedRoot();
    const rootIdentity = externalIdentity(await fsp.stat(root));
    const entries: ScannedExternalEntry[] = [];

    const walk = async (directory: string, parent: string | null): Promise<boolean> => {
      if (await fsp.realpath(directory) !== directory) {
        throw new Error('External directory changed during scan');
      }
      const children = await fsp.readdir(directory, { withFileTypes: true });
      children.sort((a, b) => a.name.localeCompare(b.name));
      for (const child of children) {
        if (child.name.startsWith('.') || (!child.isDirectory() && !child.isFile())) continue;
        if (entries.length === maxEntries) return false;
        const absolutePath = path.join(directory, child.name);
        const st = await fsp.lstat(absolutePath);
        if (child.isDirectory() !== st.isDirectory() || child.isFile() !== st.isFile()) {
          throw new Error('External directory changed during scan');
        }
        const relativePath = parent ? `${parent}/${child.name}` : child.name;
        entries.push({
          relativePath,
          parentRelativePath: parent,
          name: child.name,
          kind: st.isDirectory() ? 'folder' : 'file',
          sizeBytes: st.isFile() ? st.size : 0,
          fingerprint: externalFingerprint(st),
          identity: externalIdentity(st),
        });
        if (st.isDirectory() && !(await walk(absolutePath, relativePath))) return false;
      }
      return true;
    };

    const complete = await walk(root, null);
    if (externalIdentity(await fsp.stat(root)) !== rootIdentity) {
      throw new Error('External mount changed during scan');
    }
    return { entries, complete };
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
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= totalSize || end < start) {
    return 'invalid';
  }
  return { start, end: Math.min(end, totalSize - 1) };
}
