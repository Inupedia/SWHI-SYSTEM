// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SystemUIProvider } from '@swhi/system-ui';
import { ReferenceUnavailableView } from '../features/intents/ReferenceDirectViews';
import { DocumentViewer } from '../features/preview/DocumentViewer';
import { TransferDialog } from '../features/transfers/TransferDialog';
import type { UploadTask } from '../features/transfers/useUploads';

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

let container: HTMLDivElement | null = null;
let root: Root | null = null;

function mount(node: React.ReactNode) {
  if (root) {
    act(() => {
      root!.unmount();
    });
    root = null;
  }
  if (container) {
    container.remove();
    container = null;
  }
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root!.render(<SystemUIProvider>{node}</SystemUIProvider>);
  });
}

afterEach(() => {
  if (root) {
    act(() => {
      root!.unmount();
    });
    root = null;
  }
  if (container) {
    container.remove();
    container = null;
  }
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Files Blob Layer Product UX — Instant Upload Feedback & 410 Compliance Destroy Honesty', () => {
  it('renders hashing fingerprint progress and 秒传完成 status in TransferDialog', () => {
    const tasks: UploadTask[] = [
      {
        id: 't-hashing',
        owner: 'u1',
        label: '枢纽地质三维模型.ifc',
        destination: { locationId: 'space.personal', parentId: null },
        sizeBytes: 100 * 1024 * 1024,
        uploadedBytes: 0,
        hashingBytes: 40 * 1024 * 1024,
        status: 'uploading',
      },
      {
        id: 't-instant',
        owner: 'u1',
        label: '施工组织总设计.pdf',
        destination: { locationId: 'space.personal', parentId: null },
        sizeBytes: 4 * 1024 * 1024,
        uploadedBytes: 4 * 1024 * 1024,
        instant: true,
        status: 'complete',
      },
    ];

    mount(
      <TransferDialog
        open
        onOpenChange={() => {}}
        uploads={{
          tasks,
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
    );

    const hashingRow = document.querySelector('[data-testid="transfer-row-t-hashing"]');
    expect(hashingRow?.textContent).toContain('上传 · 校验指纹中');
    expect(hashingRow?.textContent).toContain('正在计算文件指纹…');

    const instantRow = document.querySelector('[data-testid="transfer-row-t-instant"]');
    expect(instantRow?.textContent).toContain('上传 · 秒传完成');
    expect(instantRow?.textContent).toContain('已命中相同内容指纹，免流秒传');
  });

  it('surfaces structured 410 BLOB_DESTROYED message in DocumentViewer TextViewer instead of generic range error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 'BLOB_DESTROYED',
              message: '该文件已按规定销毁，不再提供访问',
            },
          }),
          {
            status: 410,
            headers: { 'content-type': 'application/json' },
          }
        )
      )
    );

    await act(async () => {
      mount(
        <DocumentViewer
          target={{
            id: '11111111-1111-4111-8111-111111111111',
            name: '涉密地勘纪要.txt',
            extension: 'txt',
            mimeType: 'text/plain',
            sizeBytes: 256,
            sourceLabel: '个人文件',
            contentUrl: '/api/v1/files/11111111-1111-4111-8111-111111111111/content',
            readOnly: true,
            allowDownload: true,
          }}
          onClose={vi.fn()}
          onImageStep={async () => false}
          onDownload={vi.fn()}
        />
      );
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(document.body.textContent).toContain('该文件已按规定销毁，不再提供访问');
    expect(document.body.textContent).not.toContain('文件服务未返回预览范围');
  });

  it('distinguishes structured BLOB_DESTROYED from VERSION_GONE in ReferenceUnavailableView without string-matching false positives', () => {
    mount(
      <ReferenceUnavailableView
        reason="BLOB_DESTROYED"
        message="Referenced file has been destroyed by compliance policy"
        resourceId="22222222-2222-4222-8222-222222222222"
        onBackToBrowse={vi.fn()}
      />
    );
    const destroyedView = document.querySelector('[data-testid="reference-unavailable-view"]');
    expect(destroyedView?.textContent).toContain('合规已销毁 (BLOB_DESTROYED)');
    expect(destroyedView?.textContent).toContain('文件已按合规要求销毁，无法打开');

    mount(
      <ReferenceUnavailableView
        reason="VERSION_GONE"
        message="Pinned file version object is missing from storage"
        resourceId="22222222-2222-4222-8222-222222222222"
        versionId="33333333-3333-4333-8333-333333333333"
        onBackToBrowse={vi.fn()}
      />
    );
    const goneView = document.querySelector('[data-testid="reference-unavailable-view"]');
    expect(goneView?.textContent).toContain('锁定版本失效 (VERSION_GONE)');
    expect(goneView?.textContent).toContain('锁定版本已失效，无法打开');
  });
});
