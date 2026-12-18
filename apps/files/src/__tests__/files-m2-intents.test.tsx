// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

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
  window.scrollTo = () => {};
  if (typeof HTMLElement !== 'undefined' && typeof HTMLElement.prototype.animate !== 'function') {
    HTMLElement.prototype.animate = (() => ({
      finished: Promise.resolve(),
      cancel: () => {},
      play: () => {},
      pause: () => {},
      onfinish: null,
    })) as unknown as typeof HTMLElement.prototype.animate;
  }
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});
import {
  FILES_PICK_MAX_ITEMS,
  type FileNode,
  type StorageLocation,
} from '@swhi/system-contracts';
import { SystemUIProvider } from '@swhi/system-ui';
import * as fileApi from '../api';
import { NodesBrowser } from '../features/browser/NodesBrowser';
import { FileInspector } from '../features/inspector/FileInspector';
import {
  buildPreviewTargetFromResolvedReference,
  buildPreviewTargetFromVersion,
  createReferenceIdempotencyKey,
  getPickerNodeEligibility,
  matchesAcceptFilter,
  parseFilesIntentRoute,
  type AvailableReferenceResolution,
} from '../features/intents/files-intent';
import { FilesPickerBanner, FilesPickerFooter } from '../features/intents/FilesPickerBar';
import {
  ReferenceRevealRestrictedView,
  ReferenceUnavailableView,
} from '../features/intents/ReferenceDirectViews';
import { FilesSidebar } from '../features/navigator/FilesSidebar';
import { pushNavigationHistory, personalRoot } from '../features/navigator/useFilesNavigation';
import {
  handleFilesShortcutKeyDown,
  type UseFilesShortcutsOptions,
} from '../hooks/useFilesShortcuts';

const FILE_UUID = '11111111-1111-4111-8111-111111111111';
const VER_UUID_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const VER_UUID_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const MANAGED_LOC: StorageLocation = {
  id: 'space.project',
  name: '项目空间',
  description: '企业托管项目空间',
  category: 'project',
  mode: 'managed',
  status: 'online',
  readOnly: false,
  canCreate: true,
  itemCount: 12,
};

const NAS_LOC: StorageLocation = {
  id: 'loc.nas.enterprise',
  name: '企业 NAS',
  description: '企业只读共享 NAS',
  category: 'location',
  mode: 'external_ro',
  status: 'online',
  readOnly: true,
  canCreate: false,
  itemCount: 40,
};

const LOCATIONS_BY_ID = new Map<string, StorageLocation>([
  [MANAGED_LOC.id, MANAGED_LOC],
  [NAS_LOC.id, NAS_LOC],
]);

function makeNode(overrides: Partial<FileNode> = {}): FileNode {
  const id = overrides.id ?? FILE_UUID;
  const name = overrides.name ?? 'design-v1.pdf';
  const locationId = overrides.locationId ?? MANAGED_LOC.id;
  return {
    id,
    locationId,
    parentId: null,
    kind: 'file',
    name,
    virtualPath: `/${name}`,
    mimeType: 'application/pdf',
    extension: 'pdf',
    sizeBytes: 4096,
    sha256: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    etag: 'etag-1',
    version: 2,
    tags: [],
    ownerLogin: 'alice',
    status: 'active',
    isFavorite: false,
    readOnly: false,
    canBrowseLocation: true,
    capabilities: ['open', 'preview', 'download', 'copy', 'move', 'rename', 'favorite', 'trash', 'version', 'tag'],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-08T00:00:00Z',
    trashedAt: null,
    resourceRef: {
      resourceId: id,
      kind: overrides.kind ?? 'file',
      appId: 'files.workspace',
      locationId,
      name,
      route: `/location/${locationId}?node=${id}`,
    },
    ...overrides,
  };
}

let mountedContainer: HTMLDivElement | null = null;
let mountedRoot: Root | null = null;

function mount(element: React.ReactElement): HTMLDivElement {
  mountedContainer = document.createElement('div');
  document.body.appendChild(mountedContainer);
  mountedRoot = createRoot(mountedContainer);
  act(() => {
    mountedRoot!.render(<SystemUIProvider>{element}</SystemUIProvider>);
  });
  return mountedContainer;
}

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
  vi.restoreAllMocks();
});

describe('Files M2 — Intent Route Parsing, Picker Eligibility & Accept Filtering', () => {
  it('parses picker, picker-cancel, latest/pinned reference routes, swhi_route wrapper, and invalid refs', () => {
    expect(
      parseFilesIntentRoute(
        '/?mode=picker&intentSessionId=sess-1&purpose=submission&multiple=1&accept=.pdf,dwg&projectId=p-1'
      )
    ).toEqual({
      kind: 'picker',
      intentSessionId: 'sess-1',
      purpose: 'submission',
      multiple: true,
      accept: ['.pdf', 'dwg'],
      projectId: 'p-1',
    });

    // Unwraps Host swhi_route query parameter
    expect(
      parseFilesIntentRoute(
        `/?swhi_route=${encodeURIComponent(`/?mode=preview&resourceId=${FILE_UUID}&revisionMode=pinned&versionId=${VER_UUID_1}`)}`
      )
    ).toEqual({
      kind: 'reference',
      mode: 'preview',
      ref: {
        v: 1,
        resourceId: FILE_UUID,
        revision: { mode: 'pinned', versionId: VER_UUID_1 },
      },
    });

    expect(parseFilesIntentRoute('/?mode=picker-cancel&intentSessionId=sess-1&reason=timeout')).toEqual({
      kind: 'picker-cancel',
      intentSessionId: 'sess-1',
      reason: 'timeout',
    });

    // Missing versionId on pinned mode yields explicit invalid-reference (never silently downgrades to latest)
    expect(
      parseFilesIntentRoute(`/?mode=open&resourceId=${FILE_UUID}&revisionMode=pinned`)
    ).toMatchObject({
      kind: 'invalid-reference',
      mode: 'open',
    });

    // Standard directory routes return null
    expect(parseFilesIntentRoute('/location/space.personal')).toBeNull();
  });

  it('enforces submission managed-only active file constraints and accept extension/MIME filters', () => {
    const activePdf = makeNode({ id: 'n-pdf', name: 'plan.pdf', extension: 'pdf', mimeType: 'application/pdf' });
    const activeDwg = makeNode({ id: 'n-dwg', name: 'bridge.dwg', extension: 'dwg', mimeType: 'application/acad' });
    const activePng = makeNode({ id: 'n-png', name: 'photo.png', extension: 'png', mimeType: 'image/png' });
    const folder = makeNode({ id: 'n-dir', kind: 'folder', name: 'subdir', extension: '', mimeType: 'inode/directory' });
    const trashed = makeNode({ id: 'n-trash', status: 'trashed', name: 'old.pdf' });
    const nasFile = makeNode({
      id: 'n-nas',
      locationId: NAS_LOC.id,
      name: 'shared.pdf',
      readOnly: true,
      capabilities: ['open', 'preview', 'download'],
    });

    // accept filter matching
    expect(matchesAcceptFilter(activePdf, ['.pdf'])).toBe(true);
    expect(matchesAcceptFilter(activeDwg, ['DWG', '.pdf'])).toBe(true);
    expect(matchesAcceptFilter(activePng, ['image/*'])).toBe(true);
    expect(matchesAcceptFilter(activeDwg, ['.pdf'])).toBe(false);

    // submission eligibility
    const submissionRule = { purpose: 'submission' as const, accept: ['.pdf'] };
    expect(getPickerNodeEligibility(activePdf, LOCATIONS_BY_ID, submissionRule).eligible).toBe(true);
    expect(getPickerNodeEligibility(activeDwg, LOCATIONS_BY_ID, submissionRule).eligible).toBe(false);
    expect(getPickerNodeEligibility(folder, LOCATIONS_BY_ID, submissionRule).eligible).toBe(false);
    expect(getPickerNodeEligibility(trashed, LOCATIONS_BY_ID, submissionRule).eligible).toBe(false);
    expect(getPickerNodeEligibility(nasFile, LOCATIONS_BY_ID, submissionRule)).toMatchObject({
      eligible: false,
      reason: expect.stringContaining('NAS'),
    });

    // deterministic Idempotency-Key distinguishes mode & session
    const k1 = createReferenceIdempotencyKey('s1', FILE_UUID, 'submission', 'pinned');
    const k2 = createReferenceIdempotencyKey('s1', FILE_UUID, 'submission', 'pinned');
    const k3 = createReferenceIdempotencyKey('s1', FILE_UUID, 'reference', 'latest');
    expect(k1).toBe(k2);
    expect(k1).not.toBe(k3);
  });

  it('renders Picker UI banner, footer with cap 20 & cancel/confirm actions, disabled ineligible rows, and submission sidebar restrictions', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    const onRemove = vi.fn();
    const onNotify = vi.fn();
    const onNavigate = vi.fn();
    const pdfNode = makeNode({ id: 'n-1', name: 'spec.pdf' });
    const dwgNode = makeNode({ id: 'n-2', name: 'site.dwg', extension: 'dwg', mimeType: 'application/acad' });

    const container = mount(
      <div>
        <FilesPickerBanner
          picker={{
            kind: 'picker',
            intentSessionId: 'sess-ui-1',
            purpose: 'submission',
            multiple: true,
            accept: ['.pdf'],
          }}
          pinReferenceRevision={true}
          onPinReferenceRevisionChange={vi.fn()}
          ineligibleSectionHint="正式提资不支持 NAS 只读来源"
        />
        <FilesSidebar
          collapsed={false}
          section={personalRoot}
          parentId={null}
          shortcuts={[]}
          enterpriseSpaces={[MANAGED_LOC]}
          externalLocations={[NAS_LOC]}
          localMounts={[]}
          dropHandlers={() => ({ onDragOver: vi.fn(), onDrop: vi.fn() })}
          pickerPurpose="submission"
          onNotify={onNotify}
          onNavigate={onNavigate}
        />
        <NodesBrowser
          mode="list"
          nodes={[pdfNode, dwgNode]}
          activeId={null}
          total={2}
          selected={[]}
          pickerItemState={(node) => {
            const elig = getPickerNodeEligibility(node, LOCATIONS_BY_ID, {
              purpose: 'submission',
              accept: ['.pdf'],
            });
            return { eligible: elig.eligible, selected: node.id === pdfNode.id, reason: elig.reason };
          }}
          onSelect={vi.fn()}
          onOpen={vi.fn()}
          onContextSelect={vi.fn()}
          onDragStart={vi.fn()}
          onDragEnd={vi.fn()}
          dropHandlers={() => ({ onDragOver: vi.fn(), onDrop: vi.fn() })}
          renderMenu={() => null}
          onPreview={vi.fn()}
          onFavorite={vi.fn()}
          onTrash={vi.fn()}
          onPurge={vi.fn()}
          onRestore={vi.fn()}
        />
        <FilesPickerFooter
          picker={{
            kind: 'picker',
            intentSessionId: 'sess-ui-1',
            purpose: 'submission',
            multiple: true,
            accept: ['.pdf'],
          }}
          pickedNodes={[pdfNode]}
          submitting={false}
          error="服务器暂时不可用，请重试"
          onRemovePicked={onRemove}
          onClearPicked={vi.fn()}
          onCancel={onCancel}
          onConfirm={onConfirm}
        />
      </div>
    );

    expect(container.textContent).toContain('正式提资 · 强锁版本');
    expect(container.textContent).toContain(`最多 ${FILES_PICK_MAX_ITEMS} 项`);
    expect(container.textContent).toContain('已选 1 / 20 项');
    expect(container.querySelector('[data-testid="files-picker-error"]')).toBeNull();
    expect(document.body.querySelector('[data-testid="files-picker-error"]')?.textContent).toContain('服务器暂时不可用，请重试');

    // Ineligible DWG row is marked disabled; eligible PDF row is selected (verified via SSR where virtualizer uses initialRect)
    const browserHtml = renderToStaticMarkup(
      <SystemUIProvider>
        <NodesBrowser
          mode="list"
          nodes={[pdfNode, dwgNode]}
          activeId={null}
          total={2}
          selected={[]}
          pickerItemState={(node) => {
            const elig = getPickerNodeEligibility(node, LOCATIONS_BY_ID, {
              purpose: 'submission',
              accept: ['.pdf'],
            });
            return { eligible: elig.eligible, selected: node.id === pdfNode.id, reason: elig.reason };
          }}
          onSelect={vi.fn()}
          onOpen={vi.fn()}
          onContextSelect={vi.fn()}
          onDragStart={vi.fn()}
          onDragEnd={vi.fn()}
          dropHandlers={() => ({ onDragOver: vi.fn(), onDrop: vi.fn() })}
          renderMenu={() => null}
          onPreview={vi.fn()}
          onFavorite={vi.fn()}
          onTrash={vi.fn()}
          onPurge={vi.fn()}
          onRestore={vi.fn()}
        />
      </SystemUIProvider>
    );
    const pdfRowMatch = browserHtml.match(/<tr\b[^>]*data-testid="file-row-spec\.pdf"[^>]*>/);
    const dwgRowMatch = browserHtml.match(/<tr\b[^>]*data-testid="file-row-site\.dwg"[^>]*>/);
    expect(pdfRowMatch?.[0]).toContain('aria-selected="true"');
    expect(dwgRowMatch?.[0]).toContain('aria-disabled="true"');
    expect(dwgRowMatch?.[0]).toContain('data-picker-disabled="true"');
    expect(browserHtml).toContain('不可选');

    // Clicking Trash / NAS / Local in submission sidebar notifies instead of navigating
    const trashBtn = container.querySelector('[data-testid="sidebar-smart-trash"]') as HTMLButtonElement | null;
    const nasBtn = container.querySelector(`[data-testid="sidebar-loc-${NAS_LOC.id}"]`) as HTMLButtonElement | null;
    const localBtn = container.querySelector('[data-testid="sidebar-local-computer"]') as HTMLButtonElement | null;
    act(() => {
      trashBtn?.click();
      nasBtn?.click();
      localBtn?.click();
    });
    expect(onNavigate).not.toHaveBeenCalled();
    expect(onNotify).toHaveBeenCalledTimes(3);

    // Confirm and cancel callbacks fire
    const confirmBtn = container.querySelector('[data-testid="picker-confirm-btn"]') as HTMLButtonElement;
    const cancelBtn = container.querySelector('[data-testid="picker-cancel-btn"]') as HTMLButtonElement;
    act(() => {
      confirmBtn.click();
      cancelBtn.click();
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('Files M2 — Reference Direct Resolution (Latest vs Pinned, Reveal, Honest Errors)', () => {
  it('routes pinned references strictly through versioned content & preview URLs and latest through current URLs', () => {
    const pinnedResolved: AvailableReferenceResolution = {
      status: 'available',
      ref: { v: 1, resourceId: FILE_UUID, revision: { mode: 'pinned', versionId: VER_UUID_1 } },
      resolvedRevision: { mode: 'pinned', versionId: VER_UUID_1 },
      metadata: {
        id: FILE_UUID,
        locationId: MANAGED_LOC.id,
        name: 'budget.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        extension: 'xlsx',
        sizeBytes: 8192,
        sha256: 'abc123',
        etag: 'e1',
        version: 1,
        versionId: VER_UUID_1,
        retentionState: 'pinned_submission',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
        contentUrl: `/api/v1/files/${FILE_UUID}/versions/${VER_UUID_1}/content`,
        previewRepresentation: 'worksheet',
        previewUrl: `/api/v1/files/${FILE_UUID}/versions/${VER_UUID_1}/preview/worksheet`,
      },
      actions: ['open', 'preview', 'download', 'reveal', 'versions'],
    };

    const pinnedTarget = buildPreviewTargetFromResolvedReference(pinnedResolved, LOCATIONS_BY_ID);
    expect(pinnedTarget.contentUrl).toBe(`/api/v1/files/${FILE_UUID}/versions/${VER_UUID_1}/content`);
    expect(pinnedTarget.worksheetPreviewUrl).toBe(
      `/api/v1/files/${FILE_UUID}/versions/${VER_UUID_1}/preview/worksheet`
    );
    expect(pinnedTarget.officePreviewUrl).toBe(
      `/api/v1/files/${FILE_UUID}/versions/${VER_UUID_1}/preview/office`
    );
    expect(pinnedTarget.directDownloadUrl).toContain(`/versions/${VER_UUID_1}/content`);
    expect(pinnedTarget.sourceLabel).toContain('提资锁定');

    const latestResolved: AvailableReferenceResolution = {
      ...pinnedResolved,
      ref: { v: 1, resourceId: FILE_UUID, revision: { mode: 'latest' } },
      metadata: {
        ...pinnedResolved.metadata,
        name: 'plan.dwg',
        extension: 'dwg',
        mimeType: 'application/acad',
        version: 3,
        contentUrl: `/api/v1/files/${FILE_UUID}/content`,
        previewRepresentation: 'drawing',
        previewUrl: `/api/v1/files/${FILE_UUID}/preview/drawing`,
      },
    };
    const latestTarget = buildPreviewTargetFromResolvedReference(latestResolved, LOCATIONS_BY_ID);
    expect(latestTarget.contentUrl).toBe(`/api/v1/files/${FILE_UUID}/content`);
    expect(latestTarget.drawingPreviewUrl).toBe(`/api/v1/files/${FILE_UUID}/preview/drawing`);
    expect(latestTarget.sourceLabel).toContain('最新版 V3');
  });

  it('renders distinct honest unavailable views for FORBIDDEN, NOT_FOUND, and VERSION_GONE without falling back to latest', () => {
    const onBack = vi.fn();
    const onRetry = vi.fn();

    for (const [reason, expectedHeading] of [
      ['FORBIDDEN', '无权访问此文件引用'],
      ['NOT_FOUND', '文件不存在或已删除'],
      ['VERSION_GONE', '锁定版本已失效，无法打开'],
    ] as const) {
      const container = mount(
        <ReferenceUnavailableView
          reason={reason}
          message={`Server reported ${reason}`}
          resourceId={FILE_UUID}
          versionId={reason === 'VERSION_GONE' ? VER_UUID_1 : undefined}
          onRetry={onRetry}
          onBackToBrowse={onBack}
        />
      );
      const view = container.querySelector('[data-testid="reference-unavailable-view"]');
      expect(view?.getAttribute('data-reason')).toBe(reason);
      expect(container.textContent).toContain(expectedHeading);
      if (reason === 'VERSION_GONE') {
        expect(container.textContent).toContain('不会静默展示最新版');
      }
      act(() => {
        mountedRoot?.unmount();
      });
      mountedRoot = null;
      mountedContainer?.remove();
      mountedContainer = null;
    }
  });

  it('renders direct-share reveal restriction view with preview & download actions when reveal is absent', () => {
    const onPreview = vi.fn();
    const onDownload = vi.fn();
    const onBack = vi.fn();
    const resolved: AvailableReferenceResolution = {
      status: 'available',
      ref: { v: 1, resourceId: FILE_UUID, revision: { mode: 'pinned', versionId: VER_UUID_1 } },
      resolvedRevision: { mode: 'pinned', versionId: VER_UUID_1 },
      metadata: {
        id: FILE_UUID,
        locationId: MANAGED_LOC.id,
        name: 'shared-report.pdf',
        mimeType: 'application/pdf',
        extension: 'pdf',
        sizeBytes: 2048,
        sha256: null,
        etag: null,
        version: 1,
        versionId: VER_UUID_1,
        retentionState: 'pinned_submission',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
        contentUrl: `/api/v1/files/${FILE_UUID}/versions/${VER_UUID_1}/content`,
        previewRepresentation: null,
        previewUrl: null,
      },
      actions: ['open', 'preview', 'download'],
    };

    const container = mount(
      <ReferenceRevealRestrictedView
        resolved={resolved}
        onPreview={onPreview}
        onDownload={onDownload}
        onBackToBrowse={onBack}
      />
    );
    expect(container.textContent).toContain('暂无所在空间目录的浏览权限');
    act(() => {
      (container.querySelector('[data-testid="reference-restricted-preview"]') as HTMLButtonElement).click();
      (container.querySelector('[data-testid="reference-restricted-download"]') as HTMLButtonElement).click();
      (container.querySelector('[data-testid="reference-restricted-back"]') as HTMLButtonElement).click();
    });
    expect(onPreview).toHaveBeenCalledTimes(1);
    expect(onDownload).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('Files M2 — FileInspector Versions (Read-Only + Retention Lock + Preview/Download) & Reference Links', () => {
  it('shows version history with retention lock & SHA-256 to read-only users, supports version preview/download, and loads business links', async () => {
    const mockVersions: fileApi.FileVersion[] = [
      {
        versionId: VER_UUID_2,
        version: 2,
        sizeBytes: 5120,
        sha256: 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',
        authorLogin: 'alice',
        retentionState: 'standard',
        createdAt: '2026-12-09T10:00:00Z',
      },
      {
        versionId: VER_UUID_1,
        version: 1,
        sizeBytes: 4096,
        sha256: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        authorLogin: 'alice',
        retentionState: 'pinned_submission',
        createdAt: '2026-12-08T10:00:00Z',
      },
    ];
    const mockLinks: fileApi.ResourceLink[] = [
      {
        id: 'link-1',
        nodeId: FILE_UUID,
        versionId: VER_UUID_1,
        targetType: 'exchange_package',
        targetId: 'pkg-001',
        projectId: 'proj-water-01',
        purpose: 'submission',
        createdByUserId: 'user-1',
        createdAt: '2026-12-08T12:00:00Z',
      },
    ];

    vi.spyOn(fileApi, 'fetchFileVersions').mockResolvedValue(mockVersions);
    vi.spyOn(fileApi, 'fetchReferenceLinks').mockResolvedValue(mockLinks);

    // Read-only managed file (no `version` write capability, but `isManagedLocation=true` / `copy` present)
    const readOnlyNode = makeNode({
      readOnly: true,
      capabilities: ['open', 'preview', 'download', 'copy'],
    });

    const onVersionPreview = vi.fn();
    const onVersionDownload = vi.fn();

    const container = mount(
      <FileInspector
        embedded
        node={readOnlyNode}
        location="项目空间"
        isManagedLocation={true}
        onPreview={vi.fn()}
        onVersionUpload={vi.fn()}
        onVersionPreview={onVersionPreview}
        onVersionDownload={onVersionDownload}
        onChange={vi.fn(async () => {})}
      />
    );

    // Read-only user sees 历史版本 toggle but NOT 新版本 upload button
    expect(container.querySelector('[data-testid="inspector-versions-toggle"]')).not.toBeNull();
    expect(container.textContent).not.toContain('新版本');

    // Open versions disclosure and await async load
    await act(async () => {
      (container.querySelector('[data-testid="inspector-versions-toggle"]') as HTMLButtonElement).click();
      await Promise.resolve();
    });

    expect(container.querySelector('[data-testid="version-pinned-badge-1"]')?.textContent).toContain('提资锁定');
    expect(container.querySelector('[data-testid="version-sha256-1"]')?.textContent).toContain('0123456789ab');
    expect(container.textContent).not.toContain('恢复为新版本');

    // Trigger version preview & download for V1
    act(() => {
      (container.querySelector('[data-testid="version-preview-1"]') as HTMLButtonElement).click();
      (container.querySelector('[data-testid="version-download-1"]') as HTMLButtonElement).click();
    });
    expect(onVersionPreview).toHaveBeenCalledWith(mockVersions[1]);
    expect(onVersionDownload).toHaveBeenCalledWith(mockVersions[1]);

    // Verify buildPreviewTargetFromVersion routes to immutable versionId endpoints
    const v1Target = buildPreviewTargetFromVersion(readOnlyNode, mockVersions[1]!, '项目空间');
    expect(v1Target.contentUrl).toBe(`/api/v1/files/${FILE_UUID}/versions/${VER_UUID_1}/content?recordRecent=0`);
    expect(v1Target.directDownloadUrl).toBe(
      `/api/v1/files/${FILE_UUID}/versions/${VER_UUID_1}/content?download=1&recordRecent=0`
    );

    // Open business links disclosure and await async load
    await act(async () => {
      (container.querySelector('[data-testid="inspector-links-toggle"]') as HTMLButtonElement).click();
      await Promise.resolve();
    });

    expect(container.querySelector('[data-testid="inspector-links-list"]')?.textContent).toContain('正式提资');
    expect(container.querySelector('[data-testid="inspector-links-list"]')?.textContent).toContain('exchange_package');
    expect(container.querySelector('[data-testid="inspector-links-list"]')?.textContent).toContain('pkg-001');
  });
});

describe('Files M2 — FS-19 Input Focus Shortcut Protection & FS-05 Session Cache Reset', () => {
  it('blocks Delete, Backspace, Space, and Enter shortcuts when focus is inside inputs, searchboxes, or contentEditable (FS-19)', () => {
    const node = makeNode({ id: 'n-del', name: 'important.pdf' });
    const onTrash = vi.fn();
    const onOpenRemote = vi.fn();

    const baseState: UseFilesShortcutsOptions = {
      disabled: false,
      section: { kind: 'location', locationId: MANAGED_LOC.id },
      viewMode: 'list',
      gridColumns: 2,
      nodes: [node],
      localVisibleEntries: [],
      selectedId: node.id,
      selectedNodes: [node],
      clipboard: null,
      currentDestination: { locationId: MANAGED_LOC.id, parentId: null },
      canWriteHere: true,
      canGoBack: false,
      canGoForward: false,
      onStepNavigation: vi.fn(),
      onSelectAll: vi.fn(),
      onClearSelection: vi.fn(),
      onCopyOrCut: vi.fn(),
      onPaste: vi.fn(),
      onToggleSelection: vi.fn(),
      onOpenLocal: vi.fn(),
      onOpenRemote,
      onTrash,
      onPurge: vi.fn(),
    };

    const inputEl = document.createElement('input');
    const searchEl = document.createElement('div');
    searchEl.setAttribute('role', 'searchbox');
    const editableEl = document.createElement('div');
    editableEl.setAttribute('contenteditable', 'true');

    for (const target of [inputEl, searchEl, editableEl]) {
      for (const key of ['Delete', 'Backspace', ' ', 'Enter']) {
        const preventDefault = vi.fn();
        handleFilesShortcutKeyDown(
          {
            defaultPrevented: false,
            isComposing: false,
            keyCode: 0,
            key,
            altKey: false,
            metaKey: false,
            ctrlKey: false,
            shiftKey: false,
            target,
            preventDefault,
          },
          baseState
        );
        expect(preventDefault).not.toHaveBeenCalled();
      }
    }
    expect(onTrash).not.toHaveBeenCalled();
    expect(onOpenRemote).not.toHaveBeenCalled();

    // In pickerMode, Delete is ALSO blocked even when focus is on a file row
    const rowEl = document.createElement('div');
    rowEl.setAttribute('data-file-item', 'true');
    rowEl.setAttribute('data-node-id', node.id);
    const preventDefaultPicker = vi.fn();
    handleFilesShortcutKeyDown(
      {
        defaultPrevented: false,
        isComposing: false,
        keyCode: 46,
        key: 'Delete',
        altKey: false,
        metaKey: false,
        ctrlKey: false,
        shiftKey: false,
        target: rowEl,
        preventDefault: preventDefaultPicker,
      },
      { ...baseState, pickerMode: true }
    );
    expect(onTrash).not.toHaveBeenCalled();
    expect(preventDefaultPicker).not.toHaveBeenCalled();
  });

  it('purges FileInspector versions & links caches when remounted under a switched user key (FS-05)', async () => {
    const fetchVersionsSpy = vi
      .spyOn(fileApi, 'fetchFileVersions')
      .mockResolvedValueOnce([
        {
          versionId: VER_UUID_1,
          version: 1,
          sizeBytes: 1024,
          sha256: 'aaaaaaaaaaaaaaaa',
          authorLogin: 'user-a',
          retentionState: 'standard',
          createdAt: '2026-12-08T10:00:00Z',
        },
      ]);

    const node = makeNode({ id: FILE_UUID, ownerLogin: 'user-a' });
    const container = mount(
      <FileInspector
        key={`user-a:${node.id}`}
        embedded
        node={node}
        location="我的文件"
        isManagedLocation={true}
        onPreview={vi.fn()}
        onVersionUpload={vi.fn()}
        onVersionDownload={vi.fn()}
        onChange={vi.fn(async () => {})}
      />
    );

    await act(async () => {
      (container.querySelector('[data-testid="inspector-versions-toggle"]') as HTMLButtonElement).click();
      await Promise.resolve();
    });
    expect(container.textContent).toContain('user-a');
    expect(fetchVersionsSpy).toHaveBeenCalledTimes(1);

    // Switch identity key to user-b -> fresh component instance with zero user-a version cache
    const nodeB = makeNode({ id: '33333333-3333-4333-8333-333333333333', name: 'b.pdf', ownerLogin: 'user-b' });
    act(() => {
      mountedRoot!.render(
        <SystemUIProvider>
          <FileInspector
            key={`user-b:${nodeB.id}`}
            embedded
            node={nodeB}
            location="我的文件"
            isManagedLocation={true}
            onPreview={vi.fn()}
            onVersionUpload={vi.fn()}
            onVersionDownload={vi.fn()}
            onChange={vi.fn(async () => {})}
          />
        </SystemUIProvider>
      );
    });
    expect(container.textContent).not.toContain('user-a');
    expect(container.textContent).toContain('user-b');

    // Navigation history pushes and resets cleanly
    const pushed = pushNavigationHistory(
      { history: [personalRoot], index: 0 },
      { kind: 'location', locationId: 'space.project', parentId: 'dir-1' }
    );
    expect(pushed.history).toHaveLength(2);
  });
});
