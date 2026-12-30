import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { ensureS3BucketProvisioned } from './s3-bucket-provisioner.js';

describe('ensureS3BucketProvisioned (AWS SigV4 bucket auto-creation & multipart lifecycle)', () => {
  it('creates missing S3 bucket on 404 HeadBucket and configures 2-day AbortIncompleteMultipartUpload with Content-MD5', async () => {
    const calls: Array<{ method: string; url: string; headers: Record<string, string>; body: string }> = [];
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      const headers = Object.fromEntries(
        Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [
          k.toLowerCase(),
          String(v),
        ])
      );
      const bodyBuf = init?.body ? Buffer.from(init.body as Uint8Array) : Buffer.alloc(0);
      calls.push({ method, url, headers, body: bodyBuf.toString('utf8') });

      if (method === 'HEAD') {
        return new Response(null, { status: 404 });
      }
      if (method === 'PUT' && url.includes('lifecycle=')) {
        const expectedMd5 = createHash('md5').update(bodyBuf).digest('base64');
        expect(headers['content-md5']).toBe(expectedMd5);
        expect(bodyBuf.toString('utf8')).toContain('<DaysAfterInitiation>2</DaysAfterInitiation>');
        return new Response(null, { status: 200 });
      }
      return new Response(null, { status: 200 });
    }) as unknown as typeof fetch;

    const result = await ensureS3BucketProvisioned({
      endpoint: 'http://10.20.124.11:9000',
      bucket: 'swhi-datahub',
      region: 'us-east-1',
      accessKeyId: 'minioadmin',
      secretAccessKey: 'miniosecret123',
      forcePathStyle: true,
      fetchImpl,
    });

    expect(result).toEqual({ created: true, lifecycleApplied: true });
    expect(calls.map((c) => c.method)).toEqual(['HEAD', 'PUT', 'PUT']);
    expect(calls[1]!.url).toBe('http://10.20.124.11:9000/swhi-datahub');
    expect(calls[2]!.url).toContain('http://10.20.124.11:9000/swhi-datahub?lifecycle=');
  });

  it('skips CreateBucket when HeadBucket returns 200 and throws StorageError on 403', async () => {
    const okFetch = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      if ((init?.method ?? 'GET').toUpperCase() === 'HEAD') {
        return new Response(null, { status: 200 });
      }
      return new Response(null, { status: 200 });
    }) as unknown as typeof fetch;

    const existing = await ensureS3BucketProvisioned({
      endpoint: 'http://10.20.124.11:9000',
      bucket: 'swhi-core',
      region: 'us-east-1',
      accessKeyId: 'minioadmin',
      secretAccessKey: 'miniosecret123',
      forcePathStyle: true,
      fetchImpl: okFetch,
    });
    expect(existing).toEqual({ created: false, lifecycleApplied: true });
    expect(okFetch).toHaveBeenCalledTimes(2);

    const forbiddenFetch = vi.fn(async () => new Response(null, { status: 403 })) as unknown as typeof fetch;
    await expect(
      ensureS3BucketProvisioned({
        endpoint: 'http://10.20.124.11:9000',
        bucket: 'swhi-forbidden',
        region: 'us-east-1',
        accessKeyId: 'minioadmin',
        secretAccessKey: 'miniosecret123',
        forcePathStyle: true,
        fetchImpl: forbiddenFetch,
      })
    ).rejects.toMatchObject({ statusCode: 403 });
  });
});
