// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SystemUIProvider } from '@swhi/system-ui';
import {
  clearFileCsrfToken,
  FileApiError,
  setFileCsrfToken,
  uploadFileMultipart,
  UploadRestartRequiredError,
} from '../api';
import { TransferDialog } from '../features/transfers/TransferDialog';
import {
  ACTIVE_UPLOAD_DIRTY_REASON,
  computeTransferProgressPercent,
  useUploads,
  type UploadTask,
} from '../features/transfers/useUploads';

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  if (typeof window.matchMedia !== 'function') {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }),
    });
  }
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function makeFile(sizeBytes: number, name = 'drawing.bin', type = 'application/octet-stream'): File {
  const bytes = new Uint8Array(sizeBytes);
  for (let i = 0; i < Math.min(sizeBytes, 32); i += 1) bytes[i] = i % 255;
  return new File([bytes], name, { type });
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushMicrotasks(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

let mountedContainer: HTMLDivElement | null = null;
let mountedRoot: Root | null = null;

afterEach(() => {
  if (mountedRoot) {
    act(() => {
      mountedRoot!.unmount();
    });
    mountedRoot = null;
  }
  if (mountedContainer) {
    mountedContainer.remove();
    mountedContainer = null;
  }
  clearFileCsrfToken();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Files M3 — Parallel Multipart Upload Pipeline (api.ts)', () => {
  it('respects server partSize & maxConcurrency, streams slices via PUT /parts/:partIndex, enters verifying, and sends Idempotency-Key + If-Match on complete', async () => {
    setFileCsrfToken('csrf-multipart-1');
    const partSize = 1024;
    const file = makeFile(partSize * 5 + 200, 'bridge-model.ifc', 'application/octet-stream'); // 6 parts

    let activeParts = 0;
    let peakParts = 0;
    const partGates: Array<Deferred<void>> = [];
    const uploadedPartsMeta: Array<{ partIndex: number; contentType: string | null; csrf: string | null; size: number }> = [];
    let completeHeaders: { idempotencyKey: string | null; ifMatch: string | null } | null = null;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const isReq = input instanceof Request;
        const url = new URL(isReq ? input.url : String(input), 'http://localhost');
        const method = isReq ? input.method : (init?.method ?? 'GET');
        const headers = isReq ? input.headers : new Headers(init?.headers);

        if (url.pathname === '/api/v1/uploads' && method === 'POST') {
          const body = isReq ? await input.clone().json() : JSON.parse(String(init?.body ?? '{}'));
          expect(body.mode).toBe('multipart');
          expect(body.ifMatch).toBe('"etag-v1"');
          return jsonResponse(
            {
              id: '11111111-1111-4111-8111-111111111111',
              offset: 0,
              mode: 'multipart',
              partSize,
              maxConcurrency: 3,
              expiresAt: '2026-12-18T00:00:00.000Z',
              resumable: true,
            },
            201
          );
        }

        const partMatch = url.pathname.match(/^\/api\/v1\/uploads\/([^/]+)\/parts\/(\d+)$/);
        if (partMatch && method === 'PUT') {
          const partIndex = Number(partMatch[2]);
          const blob = init?.body as Blob;
          activeParts += 1;
          peakParts = Math.max(peakParts, activeParts);
          const gate = createDeferred<void>();
          partGates.push(gate);
          await gate.promise;
          activeParts -= 1;
          uploadedPartsMeta.push({
            partIndex,
            contentType: headers.get('content-type'),
            csrf: headers.get('x-csrf-token'),
            size: blob.size,
          });
          return jsonResponse({
            partIndex,
            sizeBytes: blob.size,
            sha256: 'a'.repeat(64),
            etag: `"part-${partIndex}"`,
          });
        }

        if (url.pathname === '/api/v1/uploads/11111111-1111-4111-8111-111111111111/complete' && method === 'POST') {
          completeHeaders = {
            idempotencyKey: headers.get('idempotency-key'),
            ifMatch: headers.get('if-match'),
          };
          return jsonResponse({ nodeId: '22222222-2222-4222-8222-222222222222' }, 200);
        }

        return jsonResponse({ error: { code: 'NOT_FOUND', message: 'unexpected' } }, 404);
      })
    );

    const ac = new AbortController();
    const verifying = vi.fn();
    const progressLog: number[] = [];
    const uploadPromise = uploadFileMultipart(
      { locationId: 'space.personal', parentId: null, file, ifMatch: '"etag-v1"' },
      {
        signal: ac.signal,
        retryBaseDelayMs: 0,
        onProgress: (bytes) => progressLog.push(bytes),
        onVerifying: verifying,
      }
    );

    try {
      // Wait for initial 3 concurrent parts to start (maxConcurrency=3)
      await vi.waitFor(() => {
        expect(partGates).toHaveLength(3);
      });
      expect(peakParts).toBe(3);
      expect(verifying).not.toHaveBeenCalled();

      // Release first wave
      for (const gate of partGates.splice(0, 3)) gate.resolve();
      await vi.waitFor(() => {
        expect(partGates).toHaveLength(3);
      });
      expect(peakParts).toBe(3);

      // Release second wave -> transitions to verifying -> complete
      for (const gate of partGates.splice(0, 3)) gate.resolve();
      const result = await uploadPromise;

      expect(result.nodeId).toBe('22222222-2222-4222-8222-222222222222');
      expect(verifying).toHaveBeenCalledTimes(1);
      expect(uploadedPartsMeta).toHaveLength(6);
      expect(uploadedPartsMeta.every((p) => p.contentType === 'application/octet-stream')).toBe(true);
      expect(uploadedPartsMeta.every((p) => p.csrf === 'csrf-multipart-1')).toBe(true);
      expect(uploadedPartsMeta.find((p) => p.partIndex === 5)?.size).toBe(200);
      expect(progressLog.at(-1)).toBe(file.size);
      expect(completeHeaders).toEqual({
        idempotencyKey: expect.stringContaining('upload-complete:11111111-1111-4111-8111-111111111111'),
        ifMatch: '"etag-v1"',
      });
    } finally {
      ac.abort();
      for (const gate of partGates.splice(0)) gate.resolve();
      await uploadPromise.catch(() => {});
    }
  });

  it('handles zero-byte files (FS-12) without part uploads, deadlock, or NaN progress', async () => {
    setFileCsrfToken('csrf-zero-byte');
    const seenMethods: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const isReq = input instanceof Request;
        const url = new URL(isReq ? input.url : String(input), 'http://localhost');
        const method = isReq ? input.method : (init?.method ?? 'GET');
        seenMethods.push(`${method} ${url.pathname}`);
        if (url.pathname === '/api/v1/uploads' && method === 'POST') {
          return jsonResponse(
            {
              id: '33333333-3333-4333-8333-333333333333',
              offset: 0,
              mode: 'multipart',
              partSize: 8 * 1024 * 1024,
              maxConcurrency: 4,
              expiresAt: '2026-12-18T00:00:00.000Z',
              resumable: true,
            },
            201
          );
        }
        if (url.pathname === '/api/v1/uploads/33333333-3333-4333-8333-333333333333/complete' && method === 'POST') {
          return jsonResponse({ nodeId: '44444444-4444-4444-8444-444444444444' }, 200);
        }
        return jsonResponse({}, 404);
      })
    );

    const verifying = vi.fn();
    const emptyFile = makeFile(0, 'empty.txt', 'text/plain');
    const res = await uploadFileMultipart(
      { locationId: 'space.personal', parentId: null, file: emptyFile },
      { signal: new AbortController().signal, onVerifying: verifying }
    );

    expect(res.nodeId).toBe('44444444-4444-4444-8444-444444444444');
    expect(verifying).toHaveBeenCalledOnce();
    expect(seenMethods).toEqual([
      'POST /api/v1/uploads',
      'POST /api/v1/uploads/33333333-3333-4333-8333-333333333333/complete',
    ]);
    expect(computeTransferProgressPercent(0, 0, 'uploading')).toBe(0);
    expect(computeTransferProgressPercent(0, 0, 'verifying')).toBe(100);
    expect(Number.isNaN(computeTransferProgressPercent(0, 0, 'uploading'))).toBe(false);
  });

  it('retries retryable part errors (network / 429 / 5xx) up to 3 times and NEVER retries 401/403/409/413/507', async () => {
    setFileCsrfToken('csrf-retry-test');
    const file = makeFile(512, 'retry.bin');

    // 1. Succeeds on 4th attempt (initial + 3 retries: network error -> 429 -> 503 -> 200)
    let partAttempts = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const isReq = input instanceof Request;
        const url = new URL(isReq ? input.url : String(input), 'http://localhost');
        const method = isReq ? input.method : (init?.method ?? 'GET');
        if (url.pathname === '/api/v1/uploads' && method === 'POST') {
          return jsonResponse(
            {
              id: '55555555-5555-4555-8555-555555555555',
              offset: 0,
              mode: 'multipart',
              partSize: 1024,
              maxConcurrency: 2,
              expiresAt: '2026-12-18T00:00:00.000Z',
              resumable: true,
            },
            201
          );
        }
        if (url.pathname.endsWith('/parts/0') && method === 'PUT') {
          partAttempts += 1;
          if (partAttempts === 1) throw new TypeError('Failed to fetch');
          if (partAttempts === 2) {
            return jsonResponse({ error: { code: 'RATE_LIMITED', message: 'Slow down' } }, 429);
          }
          if (partAttempts === 3) {
            return jsonResponse({ error: { code: 'UNAVAILABLE', message: 'Temporary 503' } }, 503);
          }
          return jsonResponse({ partIndex: 0, sizeBytes: 512, sha256: 'b'.repeat(64), etag: '"e0"' }, 200);
        }
        if (url.pathname.endsWith('/complete') && method === 'POST') {
          return jsonResponse({ nodeId: '66666666-6666-4666-8666-666666666666' }, 200);
        }
        return jsonResponse({}, 404);
      })
    );

    const ok = await uploadFileMultipart(
      { locationId: 'space.personal', parentId: null, file },
      { signal: new AbortController().signal, retryBaseDelayMs: 0 }
    );
    expect(ok.nodeId).toBe('66666666-6666-4666-8666-666666666666');
    expect(partAttempts).toBe(4); // 1 initial + 3 retries

    // 2. Non-retryable statuses MUST fail immediately on first attempt without retrying
    for (const status of [401, 403, 409, 413, 507]) {
      let calls = 0;
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const isReq = input instanceof Request;
          const url = new URL(isReq ? input.url : String(input), 'http://localhost');
          const method = isReq ? input.method : (init?.method ?? 'GET');
          if (url.pathname === '/api/v1/uploads' && method === 'POST') {
            return jsonResponse(
              {
                id: '77777777-7777-4777-8777-777777777777',
                offset: 0,
                mode: 'multipart',
                partSize: 1024,
                maxConcurrency: 2,
                expiresAt: '2026-12-18T00:00:00.000Z',
                resumable: true,
              },
              201
            );
          }
          if (url.pathname.endsWith('/parts/0') && method === 'PUT') {
            calls += 1;
            return jsonResponse(
              { error: { code: `ERR_${status}`, message: `Status ${status}` } },
              status
            );
          }
          return jsonResponse({}, 404);
        })
      );

      await expect(
        uploadFileMultipart(
          { locationId: 'space.personal', parentId: null, file },
          { signal: new AbortController().signal, retryBaseDelayMs: 0 }
        )
      ).rejects.toBeInstanceOf(FileApiError);
      expect(calls).toBe(1);
    }
  });

  it('throws UploadRestartRequiredError when GET /uploads/:id reports restartRequired=true or resumable=false', async () => {
    const file = makeFile(1024, 'stale.bin');
    for (const responseBody of [
      {
        id: '88888888-8888-4888-8888-888888888888',
        offset: 512,
        nodeId: null,
        mode: 'multipart',
        partSize: 512,
        maxConcurrency: 4,
        expiresAt: '2026-12-18T00:00:00.000Z',
        resumable: true,
        restartRequired: true,
        acknowledgedBytes: 512,
        uploadedParts: [],
      },
      {
        id: '88888888-8888-4888-8888-888888888888',
        offset: 512,
        nodeId: null,
        mode: 'multipart',
        partSize: 512,
        maxConcurrency: 4,
        expiresAt: '2026-12-18T00:00:00.000Z',
        resumable: false,
        restartRequired: false,
        acknowledgedBytes: 512,
        uploadedParts: [],
      },
    ]) {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => jsonResponse(responseBody, 200))
      );

      await expect(
        uploadFileMultipart(
          { locationId: 'space.personal', parentId: null, file },
          {
            signal: new AbortController().signal,
            uploadId: '88888888-8888-4888-8888-888888888888',
          }
        )
      ).rejects.toBeInstanceOf(UploadRestartRequiredError);
    }
  });
});

describe('Files M3 — useUploads State Machine, Pause/Resume, Cancel, Dirty Protection & Account Isolation', () => {
  function mountUploadsHarness(initialOwner: string | null, onDirtyChange = vi.fn()) {
    let api!: ReturnType<typeof useUploads>;
    const onChange = vi.fn();

    function Harness({ owner }: { owner: string | null }) {
      api = useUploads(owner, onChange, { onDirtyChange, retryBaseDelayMs: 0 });
      return (
        <TransferDialog
          open
          onOpenChange={() => {}}
          uploads={api}
          downloads={{
            tasks: [],
            cancel: () => {},
            retry: () => {},
            remove: () => {},
            clearFinished: () => {},
          }}
        />
      );
    }

    mountedContainer = document.createElement('div');
    document.body.appendChild(mountedContainer);
    mountedRoot = createRoot(mountedContainer);
    act(() => {
      mountedRoot!.render(
        <SystemUIProvider>
          <Harness owner={initialOwner} />
        </SystemUIProvider>
      );
    });

    return {
      getApi: () => api,
      onDirtyChange,
      onChange,
      setOwner: (nextOwner: string | null) => {
        act(() => {
          mountedRoot!.render(
            <SystemUIProvider>
              <Harness owner={nextOwner} />
            </SystemUIProvider>
          );
        });
      },
    };
  }

  it('enforces max 2 concurrent files, supports pause (no DELETE) + resume skipping uploadedParts, cancel (aborts + DELETE), beforeunload + setDirty, and logout purge', async () => {
    setFileCsrfToken('csrf-state-machine');
    let nextSessionIdx = 0;
    const deletedIds: string[] = [];
    const uploadedPartCalls: Array<{ id: string; partIndex: number }> = [];
    const partGates = new Map<string, Deferred<void>>();
    const activeFilesInFlight = new Set<string>();
    let peakConcurrentFiles = 0;
    const confirmedBySession = new Map<string, Array<{ partIndex: number; sizeBytes: number; etag: string }>>();

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const isReq = input instanceof Request;
        const url = new URL(isReq ? input.url : String(input), 'http://localhost');
        const method = isReq ? input.method : (init?.method ?? 'GET');
        const signal = isReq ? input.signal : init?.signal;

        if (url.pathname === '/api/v1/uploads' && method === 'POST') {
          nextSessionIdx += 1;
          const id = `00000000-0000-4000-8000-00000000000${nextSessionIdx}`;
          confirmedBySession.set(id, []);
          return jsonResponse(
            {
              id,
              offset: 0,
              mode: 'multipart',
              partSize: 1024,
              maxConcurrency: 1,
              expiresAt: '2026-12-18T00:00:00.000Z',
              resumable: true,
            },
            201
          );
        }

        const getMatch = url.pathname.match(/^\/api\/v1\/uploads\/([^/]+)$/);
        if (getMatch && method === 'GET') {
          const id = getMatch[1]!;
          const parts = confirmedBySession.get(id) ?? [];
          const ack = parts.reduce((sum, p) => sum + p.sizeBytes, 0);
          return jsonResponse({
            id,
            offset: ack,
            nodeId: null,
            mode: 'multipart',
            partSize: 1024,
            maxConcurrency: 2,
            expiresAt: '2026-12-18T00:00:00.000Z',
            resumable: true,
            restartRequired: false,
            acknowledgedBytes: ack,
            uploadedParts: parts,
          });
        }

        if (getMatch && method === 'DELETE') {
          deletedIds.push(getMatch[1]!);
          return jsonResponse({ ok: true, canceled: true });
        }

        const partMatch = url.pathname.match(/^\/api\/v1\/uploads\/([^/]+)\/parts\/(\d+)$/);
        if (partMatch && method === 'PUT') {
          const id = partMatch[1]!;
          const partIndex = Number(partMatch[2]);
          const blob = init?.body as Blob;
          uploadedPartCalls.push({ id, partIndex });
          activeFilesInFlight.add(id);
          peakConcurrentFiles = Math.max(peakConcurrentFiles, activeFilesInFlight.size);

          const gateKey = `${id}:${partIndex}`;
          const gate = createDeferred<void>();
          partGates.set(gateKey, gate);

          const onAbort = () => gate.reject(new DOMException('aborted', 'AbortError'));
          signal?.addEventListener('abort', onAbort, { once: true });
          try {
            await gate.promise;
          } finally {
            signal?.removeEventListener('abort', onAbort);
            activeFilesInFlight.delete(id);
          }

          confirmedBySession.get(id)?.push({
            partIndex,
            sizeBytes: blob.size,
            etag: `"e-${partIndex}"`,
          });
          return jsonResponse({
            partIndex,
            sizeBytes: blob.size,
            sha256: 'c'.repeat(64),
            etag: `"e-${partIndex}"`,
          });
        }

        const completeMatch = url.pathname.match(/^\/api\/v1\/uploads\/([^/]+)\/complete$/);
        if (completeMatch && method === 'POST') {
          return jsonResponse({ nodeId: `99999999-9999-4999-8999-${completeMatch[1]!.slice(-12)}` });
        }

        return jsonResponse({}, 404);
      })
    );

    const onDirtyChange = vi.fn();
    const harness = mountUploadsHarness('user-a', onDirtyChange);

    // Enqueue 3 files (each 2048 bytes -> 2 parts of 1024)
    act(() => {
      harness.getApi().enqueue(
        [makeFile(2048, 'f1.bin'), makeFile(2048, 'f2.bin'), makeFile(2048, 'f3.bin')],
        { locationId: 'space.personal', parentId: null }
      );
    });
    await flushMicrotasks();

    // Global max concurrency is strictly 2 files at a time
    expect(peakConcurrentFiles).toBe(2);
    expect(harness.getApi().tasks.map((t) => t.status)).toEqual(['uploading', 'uploading', 'queued']);

    // Active uploads -> setDirty(true, reason) & beforeunload registered
    expect(onDirtyChange).toHaveBeenLastCalledWith(true, ACTIVE_UPLOAD_DIRTY_REASON);
    const unloadEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unloadEvent);
    expect(unloadEvent.defaultPrevented).toBe(true);

    // Complete part 0 of f1, then pause f1 during part 1 -> NO DELETE call
    const f1Session = harness.getApi().tasks[0]!.uploadId!;
    const f2Session = harness.getApi().tasks[1]!.uploadId!;
    partGates.get(`${f1Session}:0`)!.resolve();
    await flushMicrotasks();
    expect(partGates.has(`${f1Session}:1`)).toBe(true);

    act(() => {
      harness.getApi().pause(harness.getApi().tasks[0]!);
    });
    await flushMicrotasks();
    expect(harness.getApi().tasks[0]!.status).toBe('paused');
    expect(deletedIds).toEqual([]); // Pause MUST NOT call DELETE!

    // Because f1 paused, f3 automatically starts uploading (concurrency slot freed!)
    expect(harness.getApi().tasks[2]!.status).toBe('uploading');

    // Cancel f2 -> aborts in-flight part AND calls DELETE /api/v1/uploads/:id
    act(() => {
      harness.getApi().cancel(harness.getApi().tasks[1]!);
    });
    await flushMicrotasks();
    expect(harness.getApi().tasks[1]!.status).toBe('canceled');
    expect(deletedIds).toContain(f2Session);

    // Resume f1 -> calls GET /api/v1/uploads/:id and skips already-confirmed part 0!
    const part0CallsBeforeResume = uploadedPartCalls.filter(
      (c) => c.id === f1Session && c.partIndex === 0
    ).length;
    act(() => {
      harness.getApi().resume(harness.getApi().tasks[0]!);
    });
    await flushMicrotasks();
    const part0CallsAfterResume = uploadedPartCalls.filter(
      (c) => c.id === f1Session && c.partIndex === 0
    ).length;
    expect(part0CallsAfterResume).toBe(part0CallsBeforeResume); // Part 0 skipped!

    // Finish f1 part 1
    partGates.get(`${f1Session}:1`)!.resolve();
    await flushMicrotasks();
    expect(harness.getApi().tasks[0]!.status).toBe('complete');

    // Logout (owner -> null): immediately aborts active f3, purges tasks, resets dirty to false
    harness.setOwner(null);
    await flushMicrotasks();
    expect(harness.getApi().tasks).toHaveLength(0);
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);

    const unloadAfterLogout = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unloadAfterLogout);
    expect(unloadAfterLogout.defaultPrevented).toBe(false);
  });

  it('supports restartRequired recovery button and retrying a single failed item in a batch', async () => {
    setFileCsrfToken('csrf-batch-retry');
    let failSecondFileOnce = true;
    let sessionSeq = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const isReq = input instanceof Request;
        const url = new URL(isReq ? input.url : String(input), 'http://localhost');
        const method = isReq ? input.method : (init?.method ?? 'GET');

        if (url.pathname === '/api/v1/uploads' && method === 'POST') {
          const body = isReq ? await input.clone().json() : JSON.parse(String(init?.body ?? '{}'));
          sessionSeq += 1;
          if (body.name === 'bad.bin' && failSecondFileOnce) {
            failSecondFileOnce = false;
            return jsonResponse({ error: { code: 'QUOTA_EXCEEDED', message: '空间配额不足' } }, 507);
          }
          return jsonResponse(
            {
              id: `aaaa0000-0000-4000-8000-00000000000${sessionSeq}`,
              offset: 0,
              mode: 'multipart',
              partSize: 1024,
              maxConcurrency: 2,
              expiresAt: '2026-12-18T00:00:00.000Z',
              resumable: true,
            },
            201
          );
        }
        if (url.pathname.includes('/parts/') && method === 'PUT') {
          const blob = init?.body as Blob;
          return jsonResponse({ partIndex: 0, sizeBytes: blob.size, sha256: 'd'.repeat(64), etag: '"e"' });
        }
        if (url.pathname.endsWith('/complete') && method === 'POST') {
          return jsonResponse({ nodeId: 'bbbb0000-0000-4000-8000-000000000001' });
        }
        return jsonResponse({}, 404);
      })
    );

    const onDirtyChange = vi.fn();
    const harness = mountUploadsHarness('user-b', onDirtyChange);

    act(() => {
      harness.getApi().enqueue(
        [makeFile(128, 'ok.bin'), makeFile(128, 'bad.bin')],
        { locationId: 'space.personal', parentId: null }
      );
    });
    await flushMicrotasks(12);

    expect(harness.getApi().tasks.map((t) => [t.label, t.status])).toEqual([
      ['ok.bin', 'complete'],
      ['bad.bin', 'failed'],
    ]);
    // No active uploads remain -> dirty returns to false
    expect(onDirtyChange).toHaveBeenLastCalledWith(false, undefined);

    // Retry ONLY the failed item
    const failedTask: UploadTask = harness.getApi().tasks[1]!;
    act(() => {
      harness.getApi().retry(failedTask);
    });
    await flushMicrotasks(12);
    expect(harness.getApi().tasks.map((t) => [t.label, t.status])).toEqual([
      ['ok.bin', 'complete'],
      ['bad.bin', 'complete'],
    ]);

    // Verify TransferDialog renders one-click restart button for restartRequired tasks
    const onRestart = vi.fn();
    const restartTask: UploadTask = {
      id: 't-restart',
      owner: 'user-b',
      label: '大型施工图设计说明书_终版.dwg',
      destination: { locationId: 'space.personal', parentId: null },
      sizeBytes: 4096,
      uploadedBytes: 2048,
      status: 'restartRequired',
      error: '服务端分片状态不可续传，请重新上传',
      uploadId: 'expired-session-1',
    };
    act(() => {
      mountedRoot!.render(
        <SystemUIProvider>
          <TransferDialog
            open
            onOpenChange={() => {}}
            uploads={{
              tasks: [restartTask],
              restart: onRestart,
              cancel: vi.fn(),
              retry: vi.fn(),
              remove: vi.fn(),
              clearFinished: vi.fn(),
            }}
            downloads={{
              tasks: [],
              cancel: vi.fn(),
              retry: vi.fn(),
              remove: vi.fn(),
              clearFinished: vi.fn(),
            }}
          />
        </SystemUIProvider>
      );
    });

    const restartBtn = document.querySelector('[data-testid="transfer-restart-t-restart"]') as HTMLButtonElement | null;
    expect(restartBtn).not.toBeNull();
    expect(restartBtn?.textContent).toContain('重新上传');
    act(() => {
      restartBtn?.click();
    });
    expect(onRestart).toHaveBeenCalledWith(restartTask);
  });
});
