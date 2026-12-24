import { createHash, randomUUID } from 'node:crypto';
import fs, { type Stats } from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { resolveInsideRoot } from '@swhi/file-service-core';
import {
  StorageError,
  type CompleteMultipartUploadInput,
  type ScannedExternalEntry,
  type StoredObjectResult,
  type UploadPartStreamInput,
  type UploadedPartResult,
} from './adapter.js';

/**
 * Resolves a relative storage key safely inside `rootDir` and enforces canonical `realpath` jail
 * so neither `..` traversal nor symlinks can ever escape the configured storage root.
 */
export async function resolveJailedPath(rootDir: string, relativeKey: string): Promise<string> {
  if (!relativeKey || relativeKey.includes('\0') || path.isAbsolute(relativeKey)) {
    throw new StorageError('PATH_TRAVERSAL', 'Invalid storage key', 400);
  }
  const normalized = path.posix.normalize(relativeKey.replace(/\\/g, '/'));
  if (normalized === '..' || normalized.startsWith('../') || normalized.includes('/../')) {
    throw new StorageError('PATH_TRAVERSAL', 'Path traversal rejected', 400);
  }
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

export function resolvePosixMultipartSessionDir(multipartDir: string, uploadId: string): string {
  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(uploadId)) {
    throw new StorageError('PATH_TRAVERSAL', 'Invalid upload session identifier', 400);
  }
  return path.join(multipartDir, uploadId);
}

export async function uploadPosixMultipartPartStream(
  multipartDir: string,
  input: UploadPartStreamInput
): Promise<UploadedPartResult> {
  const sessionDir = resolvePosixMultipartSessionDir(multipartDir, input.uploadId);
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

export async function verifyPosixMultipartPartsPresent(
  multipartDir: string,
  uploadId: string,
  parts: Array<{ partIndex: number; sizeBytes: number; tempKey: string | null }>
): Promise<boolean> {
  if (parts.length === 0) return true;
  const sessionDir = resolvePosixMultipartSessionDir(multipartDir, uploadId);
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

export async function completePosixMultipartUpload(
  dirs: { objectsDir: string; tmpDir: string; multipartDir: string },
  input: CompleteMultipartUploadInput
): Promise<StoredObjectResult> {
  const shard = input.objectId.slice(0, 2);
  const shardDir = path.join(dirs.objectsDir, shard);
  await fsp.mkdir(shardDir, { recursive: true });
  const finalPath = path.join(shardDir, input.objectId);
  const tmpPath = path.join(dirs.tmpDir, `${input.objectId}.part`);
  const storageKey = `objects/${shard}/${input.objectId}`;

  const hash = createHash('sha256');
  let assembledBytes = 0;

  try {
    if (input.totalSize === 0) {
      await fsp.writeFile(tmpPath, Buffer.alloc(0), { flag: 'wx' });
    } else {
      const sortedParts = [...input.parts].sort((a, b) => a.partIndex - b.partIndex);
      const sessionDir = resolvePosixMultipartSessionDir(dirs.multipartDir, input.uploadId);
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
            throw new StorageError(
              'CONFLICT',
              `Upload part ${part.partIndex} is missing or corrupted`,
              409
            );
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

export function externalStatFingerprint(st: Stats): string {
  return `${st.dev}:${st.ino}:${st.isDirectory() ? 'dir' : st.size}:${Math.trunc(st.mtimeMs)}`;
}

export function externalStatIdentity(st: Stats): string {
  return `${st.dev}:${st.ino}:${st.birthtimeMs}`;
}

export async function* scanExternalDirectoryEntries(
  root: string
): AsyncGenerator<ScannedExternalEntry> {
  const initialRootIdentity = externalStatIdentity(await fsp.stat(root));
  async function* walk(
    directory: string,
    parent: string | null
  ): AsyncGenerator<ScannedExternalEntry> {
    if ((await fsp.realpath(directory)) !== directory) {
      throw new Error('External directory changed during scan');
    }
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
        fingerprint: externalStatFingerprint(stat),
        identity: externalStatIdentity(stat),
      };
      if (stat.isDirectory()) yield* walk(absolutePath, relativePath);
    }
  }

  yield* walk(root, null);
  if (externalStatIdentity(await fsp.stat(root)) !== initialRootIdentity) {
    throw new Error('External mount changed during scan');
  }
}

export async function scanExternalDirectoryTree(
  root: string,
  maxEntries = 2000
): Promise<{ entries: ScannedExternalEntry[]; complete: boolean }> {
  const rootIdentity = externalStatIdentity(await fsp.stat(root));
  const entries: ScannedExternalEntry[] = [];

  const walk = async (directory: string, parent: string | null): Promise<boolean> => {
    if ((await fsp.realpath(directory)) !== directory) {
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
        fingerprint: externalStatFingerprint(st),
        identity: externalStatIdentity(st),
      });
      if (st.isDirectory() && !(await walk(absolutePath, relativePath))) return false;
    }
    return true;
  };

  const complete = await walk(root, null);
  if (externalStatIdentity(await fsp.stat(root)) !== rootIdentity) {
    throw new Error('External mount changed during scan');
  }
  return { entries, complete };
}
