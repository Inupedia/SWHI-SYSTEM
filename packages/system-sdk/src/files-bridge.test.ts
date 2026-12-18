import { describe, expect, it, vi } from 'vitest';
import {
  buildFileAttachmentKey,
  createFilesBridgeClient,
  createWorkspaceClientFromTransport,
  type FileRef,
  type PinnedFileRef,
  type RpcTransport,
} from './index.js';

const SAMPLE_RESOURCE_ID = '11111111-1111-4111-8111-111111111111';
const SAMPLE_VERSION_ID = '22222222-2222-4222-8222-222222222222';
const SAMPLE_HOLD_ID = '33333333-3333-4333-8333-333333333333';
const SAMPLE_ROOT_ID = '44444444-4444-4444-8444-444444444444';
const SAMPLE_APPROVAL_ID = '55555555-5555-4555-8555-555555555555';

describe('@swhi/system-sdk FilesBridgeClient & submission holds protocol', () => {
  it('uploads files via same-origin HTTP with CSRF header, query params, and progress callback', async () => {
    const seenRequests: Array<{ url: string; method?: string; headers?: HeadersInit }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      seenRequests.push({
        url: String(input),
        method: init?.method,
        headers: init?.headers,
      });
      return new Response(
        JSON.stringify({
          item: {
            key: `ref:${SAMPLE_RESOURCE_ID}:latest`,
            ref: { v: 1, resourceId: SAMPLE_RESOURCE_ID, revision: { mode: 'latest' } },
            ossId: '1868000000000000001',
            syncStatus: 'synced',
            name: '可行性研究批复.pdf',
            sizeBytes: 2048,
            version: 1,
            versionId: SAMPLE_VERSION_ID,
            status: 'available',
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const bridge = createFilesBridgeClient({
      baseUrl: '/api/v1/files-bridge',
      getCsrfToken: () => 'csrf-token-pm-123',
      fetchImpl: fetchMock,
    });

    const progressMarks: number[] = [];
    const res = await bridge.upload({
      file: new Blob(['pdf-bytes'], { type: 'application/pdf' }),
      fileName: '可行性研究批复.pdf',
      projectId: 'proj-ydjm',
      projectName: '引大济岷工程',
      category: 'approval',
      syncEnterpriseOss: true,
      onProgress: (pct) => progressMarks.push(pct),
    });

    expect(res.item.ossId).toBe('1868000000000000001');
    expect(res.item.ref?.resourceId).toBe(SAMPLE_RESOURCE_ID);
    expect(progressMarks).toContain(100);
    expect(seenRequests).toHaveLength(1);
    expect(seenRequests[0]?.url).toContain('projectId=proj-ydjm');
    expect(seenRequests[0]?.url).toContain('category=approval');
    expect(seenRequests[0]?.url).toContain('syncEnterpriseOss=1');
    expect((seenRequests[0]?.headers as Record<string, string>)['X-CSRF-Token']).toBe(
      'csrf-token-pm-123'
    );
  });

  it('constructs latest and pinned download URLs and resolves project spaces, versions, and links', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/project-spaces/proj-ydjm')) {
        return new Response(
          JSON.stringify({
            projectId: 'proj-ydjm',
            projectCode: 'XM-2026-01',
            projectName: '引大济岷工程',
            locationId: 'space.project',
            rootNodeId: SAMPLE_ROOT_ID,
            targetNodeId: SAMPLE_APPROVAL_ID,
            categoryNodes: { approval: SAMPLE_APPROVAL_ID },
            status: 'active',
            createdAt: '2026-12-18T00:00:00.000Z',
            updatedAt: '2026-12-18T00:00:00.000Z',
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/versions')) {
        return new Response(
          JSON.stringify({
            versions: [
              {
                versionId: SAMPLE_VERSION_ID,
                version: 3,
                sizeBytes: 4096,
                mimeType: 'application/acad',
                etag: '"v3"',
                retentionState: 'pinned_submission',
                authorLogin: 'geo_lead',
                createdAt: '2026-12-18T00:00:00.000Z',
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/resolve')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                key: buildFileAttachmentKey({
                  ref: {
                    v: 1,
                    resourceId: SAMPLE_RESOURCE_ID,
                    revision: { mode: 'pinned', versionId: SAMPLE_VERSION_ID },
                  },
                }),
                ref: {
                  v: 1,
                  resourceId: SAMPLE_RESOURCE_ID,
                  revision: { mode: 'pinned', versionId: SAMPLE_VERSION_ID },
                },
                name: '地质剖面图_V3.dwg',
                version: 3,
                versionId: SAMPLE_VERSION_ID,
                retentionState: 'pinned_submission',
                status: 'available',
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ links: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    const bridge = createFilesBridgeClient({ fetchImpl: fetchMock });
    const latestRef: FileRef = {
      v: 1,
      resourceId: SAMPLE_RESOURCE_ID,
      revision: { mode: 'latest' },
    };
    const pinnedRef: PinnedFileRef = {
      v: 1,
      resourceId: SAMPLE_RESOURCE_ID,
      revision: { mode: 'pinned', versionId: SAMPLE_VERSION_ID },
    };

    expect(bridge.getDownloadUrl(latestRef)).toBe(
      `/api/v1/files-bridge/files/${SAMPLE_RESOURCE_ID}/content?download=1`
    );
    expect(bridge.getDownloadUrl(pinnedRef)).toBe(
      `/api/v1/files-bridge/files/${SAMPLE_RESOURCE_ID}/content?versionId=${SAMPLE_VERSION_ID}&download=1`
    );

    const space = await bridge.getProjectSpace('proj-ydjm', { category: 'approval' });
    expect(space.targetNodeId).toBe(SAMPLE_APPROVAL_ID);

    const versions = await bridge.getVersions(SAMPLE_RESOURCE_ID);
    expect(versions).toHaveLength(1);
    expect(versions[0]?.version).toBe(3);

    const items = await bridge.resolve({ refs: [pinnedRef] });
    expect(items[0]?.name).toBe('地质剖面图_V3.dwg');
  });

  it('propagates category and exact submission holds across client.files.pick', async () => {
    const pinnedRef: PinnedFileRef = {
      v: 1,
      resourceId: SAMPLE_RESOURCE_ID,
      revision: { mode: 'pinned', versionId: SAMPLE_VERSION_ID },
    };
    const requestSpy = vi.fn(async (method: string, payload?: unknown) => {
      if (method === 'files.pick') {
        expect(payload).toEqual({
          purpose: 'submission',
          projectId: 'proj-ydjm',
          category: 'submission',
          multiple: true,
        });
        return {
          status: 'selected',
          refs: [pinnedRef],
          holds: [
            {
              ref: pinnedRef,
              holdId: SAMPLE_HOLD_ID,
              holdExpiresAt: '2026-12-18T08:00:00.000Z',
            },
          ],
        };
      }
      return undefined;
    });

    const fakeTransport: RpcTransport = {
      request: requestSpy as RpcTransport['request'],
      onEvent: () => () => {},
      isConnected: () => true,
      dispose: () => {},
    };

    const client = createWorkspaceClientFromTransport(fakeTransport);
    const result = await client.files.pick({
      purpose: 'submission',
      projectId: 'proj-ydjm',
      category: 'submission',
      multiple: true,
    });

    expect(result.status).toBe('selected');
    if (result.status === 'selected') {
      expect(result.refs).toEqual([pinnedRef]);
      expect(result.holds?.[0]?.holdId).toBe(SAMPLE_HOLD_ID);
    }
  });
});
