import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { MountedDirectoryAdapter, StorageError } from '../adapter.js';
import {
  buildCredentialAad,
  decryptNasSecret,
  deriveNasEncryptionKey,
  encryptNasSecret,
} from './crypto.js';
import { SmbConnector } from './smb-connector.js';
import { SynologyConnector } from './synology-connector.js';
import { normalizeRemotePath, RemoteAuthError } from './types.js';

async function streamToBuffer(stream: NodeJS.ReadableStream): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

describe('NAS AES-256-GCM credential crypto', () => {
  const key = deriveNasEncryptionKey('test-master-secret-at-least-32-chars!!');
  const aad = buildCredentialAad('user-1', 'loc.nas.synology', 'alice');

  it('encrypts and decrypts UTF-8 passwords cleanly with AAD binding', () => {
    const encrypted = encryptNasSecret('S3cret!密码#2026', key, aad);
    expect(encrypted.ciphertext).not.toContain('S3cret');
    expect(decryptNasSecret(encrypted, key, aad)).toBe('S3cret!密码#2026');
  });

  it('rejects decryption when user/location AAD differs or ciphertext/tag is tampered', () => {
    const encrypted = encryptNasSecret('my-nas-pass', key, aad);
    const otherUserAad = buildCredentialAad('user-2', 'loc.nas.synology', 'alice');
    expect(() => decryptNasSecret(encrypted, key, otherUserAad)).toThrow();

    const tampered = {
      ...encrypted,
      ciphertext: Buffer.from('tampered-bytes').toString('base64'),
    };
    expect(() => decryptNasSecret(tampered, key, aad)).toThrow();
  });
});

describe('normalizeRemotePath security', () => {
  it('normalizes slashes and rejects traversal, null bytes, and drive prefixes', () => {
    expect(normalizeRemotePath('')).toBe('');
    expect(normalizeRemotePath('/')).toBe('');
    expect(normalizeRemotePath('/Design/2026//plan.pdf/')).toBe('Design/2026/plan.pdf');
    expect(normalizeRemotePath('B-10F-PR01\\DOC1\\scan.pdf')).toBe('B-10F-PR01/DOC1/scan.pdf');

    expect(() => normalizeRemotePath('../etc/passwd')).toThrow();
    expect(() => normalizeRemotePath('/a/../../b')).toThrow();
    expect(() => normalizeRemotePath('C:\\Windows\\system.ini')).toThrow();
    expect(() => normalizeRemotePath('file\0.pdf')).toThrow();
  });
});

describe('SynologyConnector (mocked FileStation API)', () => {
  it('authenticates via POST body, lists shares with capacity, auto-reauths on 119, and streams HTTP 206 ranges', async () => {
    let loginCount = 0;
    let firstListExpired = true;
    const seenUrls: string[] = [];

    const mockFetch: typeof fetch = vi.fn(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      seenUrls.push(url);

      if (init?.method === 'POST') {
        const form = new URLSearchParams(String(init.body ?? ''));
        if (form.get('method') === 'login') {
          expect(url).not.toContain('passwd');
          loginCount += 1;
          if (form.get('passwd') !== 'good-pass') {
            return new Response(JSON.stringify({ success: false, error: { code: 400 } }), { status: 200 });
          }
          return new Response(JSON.stringify({ success: true, data: { sid: `sid-${loginCount}` } }), { status: 200 });
        }
        if (form.get('method') === 'logout') {
          return new Response(JSON.stringify({ success: true }), { status: 200 });
        }
      }

      const parsed = new URL(url);
      const method = parsed.searchParams.get('method');

      if (method === 'list_share') {
        if (firstListExpired) {
          firstListExpired = false;
          return new Response(JSON.stringify({ success: false, error: { code: 119 } }), { status: 200 });
        }
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              shares: [
                {
                  name: 'BIM_Projects',
                  path: '/BIM_Projects',
                  isdir: true,
                  additional: {
                    time: { mtime: 1_765_000_000 },
                    volume_status: { totalspace: 10_000_000_000, freespace: 4_000_000_000 },
                  },
                },
              ],
            },
          }),
          { status: 200 }
        );
      }

      if (method === 'getinfo') {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              files: [
                {
                  name: 'drawing.pdf',
                  path: '/BIM_Projects/drawing.pdf',
                  isdir: false,
                  additional: { size: 10, time: { mtime: 1_765_000_000 } },
                },
              ],
            },
          }),
          { status: 200 }
        );
      }

      if (method === 'download') {
        const range = (init?.headers as Record<string, string> | undefined)?.Range;
        if (range === 'bytes=2-5') {
          return new Response('2345', { status: 206, headers: { 'Content-Type': 'application/pdf' } });
        }
        return new Response('0123456789', { status: 200, headers: { 'Content-Type': 'application/pdf' } });
      }

      return new Response(JSON.stringify({ success: false, error: { code: 408 } }), { status: 200 });
    });

    const connector = new SynologyConnector({ baseUrl: 'http://nas.internal:5000', fetchImpl: mockFetch });

    // Wrong password rejected cleanly
    const bad = await connector.verifyCredentials({ username: 'alice', password: 'wrong' });
    expect(bad.ok).toBe(false);
    expect(bad.code).toBe('AUTH_FAILED');

    // Valid credentials trigger auto-reauth on 119 and return real volume capacity
    const creds = { username: 'alice', password: 'good-pass' };
    const health = await connector.probe(creds);
    expect(health).toEqual({
      status: 'online',
      connectionStatus: 'connected',
      capacityBytes: 10_000_000_000,
      availableBytes: 4_000_000_000,
    });

    // Root directory lists user's shares
    const shares = await connector.listDirectory('', creds);
    expect(shares).toHaveLength(1);
    expect(shares[0]?.name).toBe('BIM_Projects');
    expect(shares[0]?.remotePath).toBe('BIM_Projects');

    // Range 206 download
    const partial = await connector.openReadStream('BIM_Projects/drawing.pdf', { start: 2, end: 5 }, creds);
    expect(partial.isPartial).toBe(true);
    expect(partial.start).toBe(2);
    expect(partial.end).toBe(5);
    expect((await streamToBuffer(partial.stream)).toString('utf8')).toBe('2345');

    // Logout cleans up session
    await connector.disconnectSession(creds);
    expect(seenUrls.every((u) => !u.includes('good-pass'))).toBe(true);
  });
});

describe('SmbConnector guard checks', () => {
  it('requires per-user credentials when reachable in per_user mode and reports offline when unreachable', async () => {
    const net = await import('node:net');
    const server = net.createServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as { port: number };
    try {
      const reachable = new SmbConnector({
        host: '127.0.0.1',
        port: addr.port,
        share: 'private',
        authMode: 'per_user',
      });
      expect(await reachable.probe(undefined)).toEqual({
        status: 'online',
        connectionStatus: 'needs_credentials',
      });
      await expect(reachable.listDirectory('', undefined)).rejects.toBeInstanceOf(RemoteAuthError);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    const unreachable = new SmbConnector({
      host: '127.0.0.1',
      port: addr.port,
      share: 'private',
      authMode: 'per_user',
    });
    expect(await unreachable.probe(undefined)).toEqual({
      status: 'offline',
      connectionStatus: 'offline',
    });
  });
});

describe('FS-31 NAS & external mount remote rename, overwrite, and delete detection', () => {
  it('detects remote file rename, overwrite, and deletion honestly on SynologyConnector', async () => {
    // Mutable virtual NAS directory state simulating external Windows/NAS edits
    const remoteFiles = new Map<string, { name: string; content: string; mtime: number }>([
      ['/Projects/spec-v1.pdf', { name: 'spec-v1.pdf', content: 'version-1-bytes', mtime: 1_765_000_000 }],
    ]);

    const mockFetch: typeof fetch = vi.fn(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (init?.method === 'POST') {
        return new Response(JSON.stringify({ success: true, data: { sid: 'sid-fs31' } }), { status: 200 });
      }
      const parsed = new URL(url);
      const method = parsed.searchParams.get('method');

      if (method === 'list') {
        const files = [...remoteFiles.entries()].map(([p, f]) => ({
          name: f.name,
          path: p,
          isdir: false,
          additional: { size: Buffer.byteLength(f.content), time: { mtime: f.mtime } },
        }));
        return new Response(JSON.stringify({ success: true, data: { total: files.length, offset: 0, files } }), {
          status: 200,
        });
      }

      if (method === 'getinfo') {
        const requestedPaths = JSON.parse(parsed.searchParams.get('path') ?? '[]') as string[];
        const targetPath = requestedPaths[0] ?? '';
        const found = remoteFiles.get(targetPath);
        if (!found) {
          return new Response(JSON.stringify({ success: false, error: { code: 408 } }), { status: 200 });
        }
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              files: [
                {
                  name: found.name,
                  path: targetPath,
                  isdir: false,
                  additional: { size: Buffer.byteLength(found.content), time: { mtime: found.mtime } },
                },
              ],
            },
          }),
          { status: 200 }
        );
      }

      if (method === 'download') {
        const requestedPaths = JSON.parse(parsed.searchParams.get('path') ?? '[]') as string[];
        const found = remoteFiles.get(requestedPaths[0] ?? '');
        if (!found) {
          return new Response(JSON.stringify({ success: false, error: { code: 408 } }), { status: 200 });
        }
        return new Response(found.content, { status: 200 });
      }

      return new Response(JSON.stringify({ success: false, error: { code: 408 } }), { status: 200 });
    });

    const connector = new SynologyConnector({ baseUrl: 'http://nas.internal:5000', fetchImpl: mockFetch });
    const creds = { username: 'engineer', password: 'pw' };

    // 1. Initial listing & stat
    const initial = await connector.listDirectory('Projects', creds);
    expect(initial.map((e) => e.name)).toEqual(['spec-v1.pdf']);
    const initialStat = await connector.stat('Projects/spec-v1.pdf', creds);
    expect(initialStat.exists).toBe(true);
    const oldEtag = initialStat.etag;

    // 2. External overwrite changes size/mtime/etag and returns fresh content
    remoteFiles.set('/Projects/spec-v1.pdf', {
      name: 'spec-v1.pdf',
      content: 'version-2-overwritten-content',
      mtime: 1_765_000_999,
    });
    const overwrittenStat = await connector.stat('Projects/spec-v1.pdf', creds);
    expect(overwrittenStat.exists).toBe(true);
    expect(overwrittenStat.etag).not.toBe(oldEtag);
    expect(overwrittenStat.sizeBytes).toBe(Buffer.byteLength('version-2-overwritten-content'));

    // 3. External rename: old path returns exists=false (404 on openReadStream), new path appears on refresh
    remoteFiles.delete('/Projects/spec-v1.pdf');
    remoteFiles.set('/Projects/spec-renamed.pdf', {
      name: 'spec-renamed.pdf',
      content: 'version-2-overwritten-content',
      mtime: 1_765_001_200,
    });
    const oldAfterRename = await connector.stat('Projects/spec-v1.pdf', creds);
    expect(oldAfterRename.exists).toBe(false);
    await expect(connector.openReadStream('Projects/spec-v1.pdf', undefined, creds)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      statusCode: 404,
    });
    const refreshedAfterRename = await connector.listDirectory('Projects', creds);
    expect(refreshedAfterRename.map((e) => e.name)).toEqual(['spec-renamed.pdf']);

    // 4. External delete: stat returns exists=false and listing is empty
    remoteFiles.delete('/Projects/spec-renamed.pdf');
    expect((await connector.stat('Projects/spec-renamed.pdf', creds)).exists).toBe(false);
    expect(await connector.listDirectory('Projects', creds)).toEqual([]);
  });

  it('detects external mount overwrite (409 RESOURCE_CHANGED), rename, and delete (404 NOT_FOUND) on MountedDirectoryAdapter', async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-nas-fs31-'));
    try {
      const adapter = new MountedDirectoryAdapter(tmpDir, false);
      const filePath = path.join(tmpDir, 'bridge.dwg');
      await fsp.writeFile(filePath, 'dwg-initial-v1');

      const scan1 = await adapter.scanTree();
      expect(scan1.entries.map((e) => e.relativePath)).toEqual(['bridge.dwg']);
      const entry1 = scan1.entries[0]!;

      // External overwrite: stale expected fingerprint/identity must be rejected with 409 RESOURCE_CHANGED
      await fsp.writeFile(filePath, 'dwg-overwritten-v2-longer');
      await expect(
        adapter.openReadStream('bridge.dwg', undefined, {
          fingerprint: entry1.fingerprint,
          identity: entry1.identity,
        })
      ).rejects.toMatchObject({ code: 'RESOURCE_CHANGED', statusCode: 409 });

      // Refresh scan sees updated fingerprint & allows reading new content
      const scan2 = await adapter.scanTree();
      const entry2 = scan2.entries[0]!;
      expect(entry2.fingerprint).not.toBe(entry1.fingerprint);
      const read2 = await adapter.openReadStream('bridge.dwg', undefined, {
        fingerprint: entry2.fingerprint,
        identity: entry2.identity,
      });
      expect((await streamToBuffer(read2.stream)).toString('utf8')).toBe('dwg-overwritten-v2-longer');

      // External rename: old key missing (404), new key discovered on refresh
      await fsp.rename(filePath, path.join(tmpDir, 'bridge-final.dwg'));
      expect((await adapter.stat('bridge.dwg')).exists).toBe(false);
      await expect(adapter.openReadStream('bridge.dwg')).rejects.toBeInstanceOf(StorageError);
      const scan3 = await adapter.scanTree();
      expect(scan3.entries.map((e) => e.relativePath)).toEqual(['bridge-final.dwg']);

      // External delete: stat reports exists=false and scanTree returns empty
      await fsp.unlink(path.join(tmpDir, 'bridge-final.dwg'));
      expect((await adapter.stat('bridge-final.dwg')).exists).toBe(false);
      expect((await adapter.scanTree()).entries).toEqual([]);
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
