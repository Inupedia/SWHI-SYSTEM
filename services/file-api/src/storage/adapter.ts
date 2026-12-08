import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';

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
  mtimeMs: number;
  fingerprint: string;
}

export interface StorageAdapter {
  readonly mode: 'managed' | 'external_ro';
  readonly readOnly: boolean;
  ensureReady(): Promise<void>;
  putStream(source: Readable, maxBytes: number): Promise<StoredObjectResult>;
  putBuffer(buffer: Buffer): Promise<StoredObjectResult>;
  stat(storageKey: string): Promise<StorageStatResult>;
  openReadStream(storageKey: string, range?: ByteRangeRequest): Promise<ReadStreamResult>;
  deleteObject(storageKey: string): Promise<void>;
}

export class StorageError extends Error {
  readonly code: 'READ_ONLY_MOUNT' | 'PATH_TRAVERSAL' | 'NOT_FOUND' | 'PAYLOAD_TOO_LARGE' | 'INVALID_RANGE';
  readonly statusCode: number;

  constructor(
    code: 'READ_ONLY_MOUNT' | 'PATH_TRAVERSAL' | 'NOT_FOUND' | 'PAYLOAD_TOO_LARGE' | 'INVALID_RANGE',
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
export class ManagedPosixStorageAdapter implements StorageAdapter {
  readonly mode = 'managed' as const;
  readonly readOnly = false;
  private readonly objectsDir: string;
  private readonly tmpDir: string;

  constructor(private readonly rootDir: string) {
    this.objectsDir = path.join(rootDir, 'objects');
    this.tmpDir = path.join(rootDir, 'tmp');
  }

  async ensureReady(): Promise<void> {
    await fsp.mkdir(this.objectsDir, { recursive: true });
    await fsp.mkdir(this.tmpDir, { recursive: true });
  }

  async putStream(source: Readable, maxBytes: number): Promise<StoredObjectResult> {
    await this.ensureReady();
    const id = randomUUID();
    const shard = id.slice(0, 2);
    const tmpPath = path.join(this.tmpDir, `${id}.part`);
    const shardDir = path.join(this.objectsDir, shard);
    await fsp.mkdir(shardDir, { recursive: true });
    const finalPath = path.join(shardDir, id);

    const hash = createHash('sha256');
    let sizeBytes = 0;

    const writer = fs.createWriteStream(tmpPath, { flags: 'wx' });
    try {
      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const fail = (err: Error) => {
          if (settled) return;
          settled = true;
          source.destroy();
          writer.destroy();
          reject(err);
        };

        source.on('data', (chunk: Buffer | string) => {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          sizeBytes += buf.byteLength;
          if (sizeBytes > maxBytes) {
            fail(
              new StorageError(
                'PAYLOAD_TOO_LARGE',
                `File exceeds maximum upload limit (${Math.round(maxBytes / (1024 * 1024))} MB)`,
                413
              )
            );
            return;
          }
          hash.update(buf);
          if (!writer.write(buf)) {
            source.pause();
            writer.once('drain', () => source.resume());
          }
        });

        source.on('error', fail);
        writer.on('error', fail);
        source.on('end', () => {
          writer.end();
        });
        writer.on('finish', () => {
          if (!settled) {
            settled = true;
            resolve();
          }
        });
      });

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
      await fsp.unlink(fullPath);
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

  constructor(private readonly rootDir: string) {}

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
      const fullPath = await resolveJailedPath(this.rootDir, storageKey);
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

  async openReadStream(storageKey: string, range?: ByteRangeRequest): Promise<ReadStreamResult> {
    const fullPath = await resolveJailedPath(this.rootDir, storageKey);
    const st = await fsp.stat(fullPath);
    if (!st.isFile()) {
      throw new StorageError('NOT_FOUND', 'External file is missing or not a file', 404);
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

  /**
   * Scans the mounted external NAS directory safely (skipping hidden dotfiles & symlinks escaping root).
   */
  async scanTree(maxEntries = 2000): Promise<ScannedExternalEntry[]> {
    await this.ensureReady();
    const canonicalRoot = await fsp.realpath(this.rootDir);
    const results: ScannedExternalEntry[] = [];

    const walk = async (currentAbs: string, relPrefix: string | null) => {
      if (results.length >= maxEntries) return;
      const entries = await fsp.readdir(currentAbs, { withFileTypes: true });
      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (results.length >= maxEntries) break;
        if (entry.name.startsWith('.')) continue;
        const abs = path.join(currentAbs, entry.name);
        let canonical: string;
        try {
          canonical = await fsp.realpath(abs);
        } catch {
          continue;
        }
        if (canonical !== canonicalRoot && !canonical.startsWith(canonicalRoot + path.sep)) {
          continue; // Refuse symlinks escaping mount jail
        }
        const st = await fsp.stat(canonical);
        const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
        if (st.isDirectory()) {
          results.push({
            relativePath: rel,
            parentRelativePath: relPrefix,
            name: entry.name,
            kind: 'folder',
            sizeBytes: 0,
            mtimeMs: st.mtimeMs,
            fingerprint: `${st.dev}:${st.ino}:dir:${Math.trunc(st.mtimeMs)}`,
          });
          await walk(canonical, rel);
        } else if (st.isFile()) {
          results.push({
            relativePath: rel,
            parentRelativePath: relPrefix,
            name: entry.name,
            kind: 'file',
            sizeBytes: st.size,
            mtimeMs: st.mtimeMs,
            fingerprint: `${st.dev}:${st.ino}:${st.size}:${Math.trunc(st.mtimeMs)}`,
          });
        }
      }
    };

    await walk(canonicalRoot, null);
    return results;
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
