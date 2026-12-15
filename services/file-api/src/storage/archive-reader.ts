import { randomUUID } from 'node:crypto';
import { addAbortSignal, pipeline, Readable, Transform } from 'node:stream';
import { crc32 } from 'node:zlib';
import { fromRandomAccessReaderPromise, RandomAccessReader, type Entry, type ZipFile } from 'yauzl';
import { assertSafeArchiveEntryPath } from '@swhi/file-service-core';
import type { StorageAdapter } from './adapter.js';
import { ArchiveError, archiveEntryLimit } from './archive-writer.js';
import { sanitizeNodeName } from './mime.js';

interface ZipObject {
  adapter: StorageAdapter;
  key: string;
  fingerprint?: string;
  identity: string | null;
}

class StorageZipReader extends RandomAccessReader {
  constructor(private readonly object: ZipObject, private readonly signal: AbortSignal) { super(); }

  override _readStreamForRange(start: number, end: number): Readable {
    const { adapter, key, fingerprint, identity } = this.object;
    const signal = this.signal;
    const stream = async function* () {
      signal.throwIfAborted();
      const { stream: input } = await adapter.openReadStream(key, { start, end: end - 1 }, fingerprint ? { fingerprint, identity } : undefined);
      addAbortSignal(signal, input);
      try {
        for await (const chunk of input) yield chunk as Buffer;
      } finally {
        input.destroy();
      }
    };
    return Readable.from(stream(), { objectMode: false });
  }
}

export interface ExtractedArchiveEntry {
  id: string;
  name: string;
  path: string;
  parent?: ExtractedArchiveEntry;
  file?: Entry;
}

export async function openZipDirectory(
  object: ZipObject, size: number, maxBytes: number, signal: AbortSignal,
): Promise<{ zip: ZipFile; entries: ExtractedArchiveEntry[] }> {
  let zip: ZipFile | undefined;
  try {
    zip = await fromRandomAccessReaderPromise(new StorageZipReader(object, signal), size, {
      strictFileNames: true, validateEntrySizes: true, autoClose: false,
    });
    if (zip.entryCount > archiveEntryLimit) throw new ArchiveError('ARCHIVE_TOO_LARGE', 'ZIP contains too many entries', 413);
    const entries = new Map<string, ExtractedArchiveEntry>();
    const explicit = new Set<string>();
    let unpacked = 0;
    for await (const file of zip.eachEntry()) {
      signal.throwIfAborted();
      const folder = file.fileName.endsWith('/');
      const mode = (file.externalFileAttributes >>> 16) & 0o170000;
      const normal = folder ? 0o040000 : 0o100000;
      if ((mode && mode !== normal) || (file.generalPurposeBitFlag & 1)) {
        throw new ArchiveError('UNSUPPORTED_ZIP_ENTRY', 'ZIP contains a link, encrypted file or unsupported entry', 422);
      }
      const fullPath = folder ? file.fileName.slice(0, -1) : file.fileName;
      const segments = fullPath.split('/');
      try {
        assertSafeArchiveEntryPath(fullPath, '/virtual-zip-root');
      } catch {
        throw new ArchiveError('INVALID_ZIP_PATH', 'ZIP contains invalid or duplicate entry names', 422);
      }
      if (fullPath.length > 2048 || segments.length > 48 || segments.some((segment) => sanitizeNodeName(segment) !== segment) || explicit.has(fullPath)) {
        throw new ArchiveError('INVALID_ZIP_PATH', 'ZIP contains invalid or duplicate entry names', 422);
      }
      explicit.add(fullPath);
      if (!folder) {
        unpacked += file.uncompressedSize;
        if (file.uncompressedSize > maxBytes || unpacked > Math.min(4 * maxBytes, 1024 * 1024 * 1024)) {
          throw new ArchiveError('ARCHIVE_TOO_LARGE', 'Unpacked ZIP exceeds the storage limit', 413);
        }
      }

      let parent: ExtractedArchiveEntry | undefined;
      let path = '';
      for (const [index, name] of segments.entries()) {
        path = path ? `${path}/${name}` : name;
        const isFile = !folder && index === segments.length - 1;
        const existing = entries.get(path);
        if (existing?.file || existing && isFile) throw new ArchiveError('INVALID_ZIP_PATH', 'ZIP has conflicting file and folder names', 422);
        const node: ExtractedArchiveEntry = existing ?? { id: randomUUID(), name, path, parent, file: isFile ? file : undefined };
        entries.set(path, node);
        parent = node;
      }
      if (entries.size > archiveEntryLimit) throw new ArchiveError('ARCHIVE_TOO_LARGE', 'ZIP contains too many files and folders', 413);
    }
    return { zip, entries: [...entries.values()] };
  } catch (error) {
    zip?.close();
    signal.throwIfAborted();
    if (error instanceof ArchiveError) throw error;
    throw new ArchiveError('INVALID_ZIP', 'The ZIP directory could not be read', 422);
  }
}

export async function openZipFileEntry(zip: ZipFile, entry: Entry, signal: AbortSignal): Promise<Readable> {
  let stream: Readable;
  try {
    stream = await zip.openReadStreamPromise(entry);
  } catch {
    signal.throwIfAborted();
    throw new ArchiveError('INVALID_ZIP', 'A ZIP file entry could not be opened', 422);
  }
  let crc = 0;
  const verified = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      crc = crc32(chunk, crc);
      done(null, chunk);
    },
    flush(done) {
      done(crc === entry.crc32 ? undefined : new ArchiveError('INVALID_ZIP_CHECKSUM', 'ZIP file checksum does not match', 422));
    },
  });
  pipeline(stream, verified, () => {});
  addAbortSignal(signal, verified);
  return verified;
}
