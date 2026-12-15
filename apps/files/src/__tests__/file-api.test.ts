import { afterEach, describe, expect, it, vi } from 'vitest';
import { SwhiApiError } from '@swhi/api-client';
import type { FileNode } from '@swhi/system-contracts';
import {
  checkFileSession,
  clearFileCsrfToken,
  createFolder,
  deleteNode,
  fetchNodes,
  FileApiError,
  getFileArchiveDownloadUrl,
  getFileContentUrl,
  getFileCsrfToken,
  getFilePreviewUrl,
  logoutFileSession,
  redeemFileLaunchTicket,
  setFileCsrfToken,
  uploadFile,
  uploadFileInChunks,
} from '../api';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function makeFileNode(overrides: Partial<FileNode> = {}): FileNode {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    locationId: 'space.personal',
    parentId: null,
    kind: 'file',
    name: 'design.dwg',
    virtualPath: '/design.dwg',
    mimeType: 'application/acad',
    extension: 'dwg',
    sizeBytes: 12,
    sha256: null,
    etag: null,
    version: 1,
    tags: [],
    ownerLogin: 'alice',
    status: 'active',
    isFavorite: false,
    readOnly: false,
    canBrowseLocation: true,
    capabilities: ['open', 'preview', 'download'],
    createdAt: '2026-12-15T10:00:00.000Z',
    updatedAt: '2026-12-15T10:00:00.000Z',
    trashedAt: null,
    resourceRef: {
      resourceId: '11111111-1111-4111-8111-111111111111',
      kind: 'file',
      appId: 'files.workspace',
      locationId: 'space.personal',
      name: 'design.dwg',
      route: '/location/space.personal?node=11111111-1111-4111-8111-111111111111',
    },
    ...overrides,
  };
}

describe('apps/files OpenAPI client (@swhi/api-client/files)', () => {
  afterEach(() => {
    clearFileCsrfToken();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('captures CSRF from auth/me & redeem-ticket, injects on JSON mutations, and clears on logout & 401', async () => {
    const seen: Array<{ method: string; path: string; csrf: string | null }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const request = input instanceof Request ? input : new Request(String(input));
        const url = new URL(request.url);
        seen.push({
          method: request.method,
          path: `${url.pathname}${url.search}`,
          csrf: request.headers.get('x-csrf-token'),
        });

        if (url.pathname === '/api/v1/auth/me') {
          return jsonResponse({
            authenticated: true,
            businessSessionId: '22222222-2222-4222-8222-222222222222',
            csrfToken: 'files-csrf-from-me-123456',
            grantedCapabilities: ['session:summary'],
            sessionExpiresAt: '2026-12-16T00:00:00.000Z',
            user: {
              id: '33333333-3333-4333-8333-333333333333',
              login: 'alice',
              displayName: 'Alice',
              roles: ['employee'],
            },
          });
        }
        if (url.pathname === '/api/v1/auth/redeem-ticket') {
          return jsonResponse({
            authenticated: true,
            businessSessionId: '22222222-2222-4222-8222-222222222222',
            csrfToken: 'files-csrf-from-ticket-789012',
            grantedCapabilities: ['session:summary'],
            sessionExpiresAt: '2026-12-16T00:00:00.000Z',
            user: {
              id: '33333333-3333-4333-8333-333333333333',
              login: 'alice',
              displayName: 'Alice',
              roles: ['employee'],
            },
          });
        }
        if (url.pathname === '/api/v1/nodes' && request.method === 'GET') {
          return jsonResponse({
            items: [],
            total: 0,
            page: 1,
            pageSize: 50,
            breadcrumbs: [],
            canCreate: true,
          });
        }
        if (url.pathname === '/api/v1/folders') {
          return jsonResponse({ node: makeFileNode({ kind: 'folder', name: 'Specs' }) }, 201);
        }
        if (url.pathname === '/api/v1/nodes/expired-node') {
          return jsonResponse(
            { error: { code: 'UNAUTHENTICATED', message: 'Expired', requestId: 'req-file-401' } },
            401
          );
        }
        return jsonResponse({ ok: true });
      })
    );

    const me = await checkFileSession();
    expect(me?.authenticated).toBe(true);
    expect(getFileCsrfToken()).toBe('files-csrf-from-me-123456');

    await fetchNodes({ view: 'browse', locationId: 'space.personal', foldersOnly: true });
    const folder = await createFolder({ locationId: 'space.personal', name: 'Specs' });
    expect(folder.name).toBe('Specs');

    const redeemed = await redeemFileLaunchTicket('launch-ticket-xyz');
    expect(redeemed?.authenticated).toBe(true);
    expect(getFileCsrfToken()).toBe('files-csrf-from-ticket-789012');

    let caught: unknown;
    try {
      await deleteNode('expired-node', true);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(FileApiError);
    expect(caught).toBeInstanceOf(SwhiApiError);
    expect((caught as FileApiError).status).toBe(401);
    expect((caught as FileApiError).requestId).toBe('req-file-401');
    expect(getFileCsrfToken()).toBeNull();

    setFileCsrfToken('files-csrf-logout-token');
    await logoutFileSession();
    expect(getFileCsrfToken()).toBeNull();

    expect(seen).toEqual([
      { method: 'GET', path: '/api/v1/auth/me', csrf: null },
      {
        method: 'GET',
        path: '/api/v1/nodes?view=browse&page=1&pageSize=50&locationId=space.personal&foldersOnly=1',
        csrf: null,
      },
      { method: 'POST', path: '/api/v1/folders', csrf: 'files-csrf-from-me-123456' },
      { method: 'POST', path: '/api/v1/auth/redeem-ticket', csrf: null },
      {
        method: 'DELETE',
        path: '/api/v1/nodes/expired-node?permanent=1',
        csrf: 'files-csrf-from-ticket-789012',
      },
      { method: 'POST', path: '/api/v1/auth/logout', csrf: 'files-csrf-logout-token' },
    ]);
  });

  it('sends shared CsrfTokenStore X-CSRF-Token header in XHR multipart uploadFile', async () => {
    const recordedHeaders = new Map<string, string>();
    let openedUrl = '';
    let openedMethod = '';
    let withCredentials = false;

    class MockXMLHttpRequest {
      status = 201;
      responseText = JSON.stringify({ node: makeFileNode({ name: 'report.pdf' }) });
      withCredentials = false;
      upload: { onprogress: ((ev: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = {
        onprogress: null,
      };
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      onloadend: (() => void) | null = null;

      open(method: string, url: string) {
        openedMethod = method;
        openedUrl = url;
      }

      setRequestHeader(name: string, value: string) {
        recordedHeaders.set(name.toLowerCase(), value);
      }

      abort() {}

      send() {
        withCredentials = this.withCredentials;
        this.upload.onprogress?.({ lengthComputable: true, loaded: 5, total: 10 });
        this.onload?.();
        this.onloadend?.();
      }
    }

    vi.stubGlobal('XMLHttpRequest', MockXMLHttpRequest);
    setFileCsrfToken('xhr-shared-csrf-token');

    const progress: number[] = [];
    const file = new File(['hello-file'], 'report.pdf', { type: 'application/pdf' });
    const ac = new AbortController();
    const node = await uploadFile(
      { locationId: 'space.personal', parentId: 'folder-1', file, conflict: 'keepBoth' },
      ac.signal,
      (bytes) => progress.push(bytes)
    );

    expect(node.name).toBe('report.pdf');
    expect(openedMethod).toBe('POST');
    expect(openedUrl).toBe(
      '/api/v1/files/upload?locationId=space.personal&parentId=folder-1&conflict=keepBoth'
    );
    expect(withCredentials).toBe(true);
    expect(recordedHeaders.get('x-csrf-token')).toBe('xhr-shared-csrf-token');
    expect(progress).toEqual([5]);
  });

  it('uses typed JSON session endpoints and native octet-stream PATCH with shared CSRF in uploadFileInChunks', async () => {
    const seen: Array<{ method: string; path: string; csrf: string | null; contentType: string | null }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const isReq = input instanceof Request;
        const url = new URL(isReq ? input.url : String(input), 'http://localhost');
        const method = isReq ? input.method : (init?.method ?? 'GET');
        const headers = isReq ? input.headers : new Headers(init?.headers);
        seen.push({
          method,
          path: `${url.pathname}${url.search}`,
          csrf: headers.get('x-csrf-token'),
          contentType: headers.get('content-type'),
        });

        if (url.pathname === '/api/v1/uploads' && method === 'POST') {
          return jsonResponse({ id: 'upload-session-1', offset: 0 }, 201);
        }
        if (url.pathname === '/api/v1/uploads/upload-session-1' && method === 'PATCH') {
          return jsonResponse({ offset: 11 }, 200);
        }
        if (url.pathname === '/api/v1/uploads/upload-session-1/complete' && method === 'POST') {
          return jsonResponse({ nodeId: '11111111-1111-4111-8111-111111111111' }, 200);
        }
        return jsonResponse({}, 404);
      })
    );

    setFileCsrfToken('chunked-shared-csrf-token');
    const file = new File(['hello-world'], 'big.bin', { type: 'application/octet-stream' });
    const sessions: string[] = [];
    const bytesProgress: number[] = [];

    await uploadFileInChunks(
      { locationId: 'space.personal', file, conflict: 'fail' },
      {
        signal: new AbortController().signal,
        onSession: (id) => sessions.push(id),
        onProgress: (bytes) => bytesProgress.push(bytes),
      }
    );

    expect(sessions).toEqual(['upload-session-1']);
    expect(bytesProgress).toEqual([0, 11]);
    expect(seen).toEqual([
      {
        method: 'POST',
        path: '/api/v1/uploads',
        csrf: 'chunked-shared-csrf-token',
        contentType: 'application/json',
      },
      {
        method: 'PATCH',
        path: '/api/v1/uploads/upload-session-1?offset=0',
        csrf: 'chunked-shared-csrf-token',
        contentType: 'application/octet-stream',
      },
      {
        method: 'POST',
        path: '/api/v1/uploads/upload-session-1/complete',
        csrf: 'chunked-shared-csrf-token',
        contentType: 'application/json',
      },
    ]);
  });

  it('builds centralized URLs for binary content, archive downloads, and polymorphic previews', () => {
    expect(getFileContentUrl('node/1', { download: true, version: 3, recordRecent: false })).toBe(
      '/api/v1/files/node%2F1/content?download=1&version=3&recordRecent=0'
    );
    expect(getFileArchiveDownloadUrl(['a', 'b'], { transfer: 'tx-1' })).toBe(
      '/api/v1/files/archive?ids=a%2Cb&transfer=tx-1'
    );
    expect(getFilePreviewUrl('node-1', 'office')).toBe('/api/v1/files/node-1/preview/office');
    expect(getFilePreviewUrl('node-1', 'drawing')).toBe('/api/v1/files/node-1/preview/drawing');
    expect(getFilePreviewUrl('node-1', 'worksheet')).toBe('/api/v1/files/node-1/preview/worksheet');
  });
});
