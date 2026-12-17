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
  getFileContentUrl,
  getFileCsrfToken,
  getFilePreviewUrl,
  logoutFileSession,
  redeemFileLaunchTicket,
  setFileCsrfToken,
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

  it('builds centralized URLs for binary content and polymorphic previews', () => {
    expect(getFileContentUrl('node/1', { download: true, version: 3, recordRecent: false })).toBe(
      '/api/v1/files/node%2F1/content?download=1&version=3&recordRecent=0'
    );
    expect(getFilePreviewUrl('node-1', 'office')).toBe('/api/v1/files/node-1/preview/office');
    expect(getFilePreviewUrl('node-1', 'drawing')).toBe('/api/v1/files/node-1/preview/drawing');
    expect(getFilePreviewUrl('node-1', 'worksheet')).toBe('/api/v1/files/node-1/preview/worksheet');
  });
});
