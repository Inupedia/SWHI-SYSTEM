// @vitest-environment jsdom
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearFileCsrfToken, setFileCsrfToken, uploadFileMultipart } from '../api';
import { computeFileSha256 } from '../api-modules/instant-upload';
import { hashBlobIncremental, IncrementalSha256 } from '../api-modules/sha256-core';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

afterEach(() => {
  clearFileCsrfToken();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Files Phase 4 — Incremental SHA-256 & Restricted Instant Upload Preflight', () => {
  it('IncrementalSha256 and computeFileSha256 match Node crypto SHA-256 across empty, padding-boundary (55/56/64/65B), and multi-chunk inputs', async () => {
    const sizes = [0, 1, 31, 55, 56, 63, 64, 65, 128, 4097];
    for (const size of sizes) {
      const bytes = new Uint8Array(size);
      for (let i = 0; i < size; i += 1) {
        bytes[i] = (i * 131 + 17) & 0xff;
      }
      const expected = createHash('sha256').update(bytes).digest('hex');

      // Odd-sized streaming updates
      const streaming = new IncrementalSha256();
      let offset = 0;
      let step = 7;
      while (offset < size) {
        const end = Math.min(offset + step, size);
        streaming.update(bytes.subarray(offset, end));
        offset = end;
        step = (step * 3 + 5) % 71 || 1;
      }
      expect(streaming.digestHex()).toBe(expected);

      // Blob chunked hashing with tiny chunkBytes=61 to exercise cross-slice boundaries
      const blob = new Blob([bytes]);
      expect(await hashBlobIncremental(blob, undefined, 61)).toBe(expected);
      expect(await computeFileSha256(blob)).toBe(expected);
    }
  });

  it('short-circuits uploadFileMultipart with zero multipart session or part traffic when /api/v1/uploads/instant returns { instant: true }', async () => {
    setFileCsrfToken('csrf-instant-hit');
    const payload = new Uint8Array(2048);
    for (let i = 0; i < payload.length; i += 1) payload[i] = i & 0xff;
    const expectedSha = createHash('sha256').update(payload).digest('hex');
    const file = new File([payload], 'hydraulic-calc.pdf', { type: 'application/pdf' });

    const seenCalls: string[] = [];
    let instantReqBody: Record<string, unknown> | null = null;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const isReq = input instanceof Request;
        const url = new URL(isReq ? input.url : String(input), 'http://localhost');
        const method = isReq ? input.method : (init?.method ?? 'GET');
        seenCalls.push(`${method} ${url.pathname}`);

        if (url.pathname === '/api/v1/uploads/instant' && method === 'POST') {
          instantReqBody = isReq
            ? ((await input.clone().json()) as Record<string, unknown>)
            : (JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
          return jsonResponse({
            instant: true,
            nodeId: '77777777-7777-4777-8777-777777777777',
          });
        }
        return jsonResponse({ error: { code: 'UNEXPECTED', message: 'should not hit multipart' } }, 500);
      })
    );

    const onHashing = vi.fn();
    const onProgress = vi.fn();
    const onVerifying = vi.fn();
    const onSession = vi.fn();

    const result = await uploadFileMultipart(
      {
        locationId: 'space.personal',
        parentId: null,
        file,
        conflict: 'keepBoth',
      },
      {
        signal: new AbortController().signal,
        instantMinBytes: 1,
        onHashing,
        onProgress,
        onVerifying,
        onSession,
      }
    );

    expect(result).toEqual({
      nodeId: '77777777-7777-4777-8777-777777777777',
      instant: true,
    });
    expect(seenCalls).toEqual(['POST /api/v1/uploads/instant']);
    expect(instantReqBody).toMatchObject({
      locationId: 'space.personal',
      parentId: null,
      name: 'hydraulic-calc.pdf',
      sizeBytes: 2048,
      sha256: expectedSha,
      conflict: 'keepBoth',
    });
    expect(onHashing).toHaveBeenCalledWith(2048, 2048);
    expect(onSession).not.toHaveBeenCalled();
    expect(onProgress).toHaveBeenCalledWith(2048, 1, 1);
    expect(onVerifying).toHaveBeenCalledOnce();
  });

  it('falls back seamlessly to standard multipart upload when /api/v1/uploads/instant returns { instant: false }', async () => {
    setFileCsrfToken('csrf-instant-miss');
    const file = new File([new Uint8Array(1500)], 'new-survey.dwg', {
      type: 'application/octet-stream',
    });

    const seenCalls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const isReq = input instanceof Request;
        const url = new URL(isReq ? input.url : String(input), 'http://localhost');
        const method = isReq ? input.method : (init?.method ?? 'GET');
        seenCalls.push(`${method} ${url.pathname}`);

        if (url.pathname === '/api/v1/uploads/instant' && method === 'POST') {
          return jsonResponse({ instant: false }, 200);
        }
        if (url.pathname === '/api/v1/uploads' && method === 'POST') {
          return jsonResponse(
            {
              id: '11111111-1111-4111-8111-111111111119',
              offset: 0,
              mode: 'multipart',
              partSize: 1024,
              maxConcurrency: 2,
              expiresAt: '2026-12-25T00:00:00.000Z',
              resumable: true,
            },
            201
          );
        }
        const partMatch = url.pathname.match(/^\/api\/v1\/uploads\/([^/]+)\/parts\/(\d+)$/);
        if (partMatch && method === 'PUT') {
          const blob = init?.body as Blob;
          return jsonResponse({
            partIndex: Number(partMatch[2]),
            sizeBytes: blob.size,
            sha256: 'a'.repeat(64),
            etag: `"p-${partMatch[2]}"`,
          });
        }
        if (url.pathname.endsWith('/complete') && method === 'POST') {
          return jsonResponse({ nodeId: '88888888-8888-4888-8888-888888888888' });
        }
        return jsonResponse({}, 404);
      })
    );

    const res = await uploadFileMultipart(
      { locationId: 'space.personal', parentId: null, file },
      { signal: new AbortController().signal, instantMinBytes: 1024 }
    );

    expect(res).toEqual({ nodeId: '88888888-8888-4888-8888-888888888888' });
    expect(seenCalls).toEqual([
      'POST /api/v1/uploads/instant',
      'POST /api/v1/uploads',
      'PUT /api/v1/uploads/11111111-1111-4111-8111-111111111119/parts/0',
      'PUT /api/v1/uploads/11111111-1111-4111-8111-111111111119/parts/1',
      'POST /api/v1/uploads/11111111-1111-4111-8111-111111111119/complete',
    ]);
  });
});
