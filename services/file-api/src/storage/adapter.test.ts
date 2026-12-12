import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ManagedPosixStorageAdapter,
  MountedDirectoryAdapter,
  StorageError,
  parseHttpRangeHeader,
} from './adapter.js';
import { sanitizeNodeName } from './mime.js';

describe('@swhi/file-api StorageAdapters & security guards', () => {
  let tmpRoot: string;

  beforeEach(async () => {
    tmpRoot = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-files-test-'));
  });

  afterEach(async () => {
    // Windows may leave a dangling reparse point if rm removes the target first.
    if (process.platform === 'win32') {
      await fsp.rm(path.join(tmpRoot, 'nas', 'escape-link.txt'), { force: true });
    }
    await fsp.rm(tmpRoot, { recursive: true, force: true });
  });

  it('streams uploads atomically, verifies SHA-256, and serves exact RFC 9110 byte ranges', async () => {
    const adapter = new ManagedPosixStorageAdapter(path.join(tmpRoot, 'managed'));
    const payload = Buffer.from('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'utf8');
    const stored = await adapter.putStream(Readable.from([payload.subarray(0, 10), payload.subarray(10)]), 1024);

    expect(stored.sizeBytes).toBe(payload.byteLength);
    expect(stored.sha256).toHaveLength(64);
    expect(stored.storageKey).toMatch(/^objects\/[0-9a-f]{2}\//);

    const partial = await adapter.openReadStream(stored.storageKey, { start: 10, end: 19 });
    expect(partial.isPartial).toBe(true);
    const chunks: Buffer[] = [];
    for await (const c of partial.stream) {
      chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
    }
    expect(Buffer.concat(chunks).toString('utf8')).toBe('ABCDEFGHIJ');

    // Enforce upload size ceiling
    await expect(
      adapter.putStream(Readable.from([Buffer.alloc(2048)]), 1024)
    ).rejects.toMatchObject({ code: 'PAYLOAD_TOO_LARGE', statusCode: 413 });
  });

  it('blocks path traversal, escaping symlinks, and writes on read-only external NAS mounts', async () => {
    const nasRoot = path.join(tmpRoot, 'nas');
    const outsideFile = path.join(tmpRoot, 'secret.txt');
    await fsp.mkdir(nasRoot, { recursive: true });
    await fsp.writeFile(outsideFile, 'top-secret');
    await fsp.writeFile(path.join(nasRoot, 'report.txt'), 'safe-report');
    await fsp.symlink(outsideFile, path.join(nasRoot, 'escape-link.txt'));

    const nas = new MountedDirectoryAdapter(nasRoot);
    await expect(nas.putBuffer(Buffer.from('x'))).rejects.toBeInstanceOf(StorageError);
    await expect(nas.openReadStream('../secret.txt')).rejects.toMatchObject({ code: 'PATH_TRAVERSAL' });
    await expect(nas.openReadStream('escape-link.txt')).rejects.toMatchObject({ code: 'PATH_TRAVERSAL' });

    // scanTree must include safe-report and skip the escaping symlink!
    const { entries: scanned } = await nas.scanTree();
    expect(scanned.map((e) => e.relativePath)).toEqual(['report.txt']);
  });

  it('validates HTTP Range headers and rejects dangerous node names', () => {
    expect(parseHttpRangeHeader('bytes=0-99', 500)).toEqual({ start: 0, end: 99 });
    expect(parseHttpRangeHeader('bytes=450-', 500)).toEqual({ start: 450, end: 499 });
    expect(parseHttpRangeHeader('bytes=-50', 500)).toEqual({ start: 450, end: 499 });
    expect(parseHttpRangeHeader('bytes=600-700', 500)).toBe('invalid');
    expect(parseHttpRangeHeader('items=0-10', 500)).toBe('invalid');

    expect(sanitizeNodeName('../etc/passwd')).toBeNull();
    expect(sanitizeNodeName('foo/bar.pdf')).toBeNull();
    expect(sanitizeNodeName('工程设计报告.pdf')).toBe('工程设计报告.pdf');
  });
});
