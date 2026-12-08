import { describe, expect, it, vi } from 'vitest';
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
  it('requires per-user credentials when configured in per_user mode', async () => {
    const connector = new SmbConnector({
      host: '127.0.0.1',
      share: 'private',
      authMode: 'per_user',
    });
    expect(await connector.probe(undefined)).toEqual({
      status: 'online',
      connectionStatus: 'needs_credentials',
    });
    await expect(connector.listDirectory('', undefined)).rejects.toBeInstanceOf(RemoteAuthError);
  });
});
