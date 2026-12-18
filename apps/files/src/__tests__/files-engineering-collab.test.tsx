// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FileNode, StorageLocation } from '@swhi/system-contracts';
import { SystemUIProvider } from '@swhi/system-ui';
import * as fileApi from '../api';
import { FileInspector } from '../features/inspector/FileInspector';
import {
  buildPreviewTargetFromResolvedReference,
  createReferenceIdempotencyKey,
  type AvailableReferenceResolution,
  type PickerIntentRoute,
} from '../features/intents/files-intent';
import { FilesPickerFooter } from '../features/intents/FilesPickerBar';
import { useFilesPicker } from '../features/intents/useFilesPicker';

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

const mounted: Array<{ root: Root; el: HTMLDivElement }> = [];

afterEach(() => {
  while (mounted.length > 0) {
    const item = mounted.pop()!;
    act(() => item.root.unmount());
    item.el.remove();
  }
  vi.restoreAllMocks();
});

function renderDom(element: React.ReactElement): HTMLDivElement {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => {
    root.render(<SystemUIProvider>{element}</SystemUIProvider>);
  });
  mounted.push({ root, el });
  return el;
}

const NODE_ID = '50000000-0000-4000-8000-000000000010';
const V3_ID = '60000000-0000-4000-8000-000000000003';
const V4_ID = '60000000-0000-4000-8000-000000000004';

const PROJECT_LOC: StorageLocation = {
  id: 'space.project',
  name: '水电设计项目空间',
  description: '企业托管项目空间',
  category: 'project',
  mode: 'managed',
  status: 'online',
  readOnly: false,
  canCreate: true,
  itemCount: 8,
};

function makeNode(overrides: Partial<FileNode> = {}): FileNode {
  return {
    id: NODE_ID,
    locationId: 'space.project',
    parentId: null,
    kind: 'file',
    name: '3号隧洞工程地质剖面图.dwg',
    virtualPath: '/3号隧洞工程地质剖面图.dwg',
    extension: 'dwg',
    mimeType: 'application/octet-stream',
    sizeBytes: 2048,
    sha256: 'a'.repeat(64),
    etag: '"etag-v3"',
    version: 3,
    currentVersionId: V3_ID,
    status: 'active',
    ownerLogin: 'geologist',
    isFavorite: false,
    readOnly: false,
    canBrowseLocation: true,
    tags: [],
    capabilities: ['preview', 'download', 'rename', 'version', 'checkout', 'submit', 'manageAcl'],
    createdAt: '2026-12-18T00:00:00.000Z',
    updatedAt: '2026-12-18T01:00:00.000Z',
    trashedAt: null,
    resourceRef: {
      appId: 'files.workspace',
      locationId: 'space.project',
      kind: 'file',
      name: '3号隧洞工程地质剖面图.dwg',
      resourceId: NODE_ID,
    },
    ...overrides,
  };
}

const SUBMISSION_INTENT: PickerIntentRoute = {
  kind: 'picker',
  intentSessionId: 'intent-sub-v3',
  purpose: 'submission',
  multiple: false,
  accept: ['.dwg', '.pdf'],
};

describe('P0-2 & P0-3 Picker exact versionId locking, 409 VERSION_CONFLICT recovery, and hold release', () => {
  it('submits explicit versionId + expectedEtag, handles 409 VERSION_CONFLICT, refreshes to V4, and confirms', async () => {
    const locationsById = new Map([[PROJECT_LOC.id, PROJECT_LOC]]);
    const resolveIntent = vi.fn(async () => {});
    const cancelIntent = vi.fn(async () => {});
    const onNotify = vi.fn();

    const createRefSpy = vi
      .spyOn(fileApi, 'createFileReference')
      .mockRejectedValueOnce(
        new fileApi.FileApiError(
          409,
          'VERSION_CONFLICT',
          '文件已更新至最新版本 V4（原选中版本为 V3），请刷新并重新确认后再正式提资'
        )
      )
      .mockResolvedValueOnce({
        ref: { v: 1, resourceId: NODE_ID, revision: { mode: 'pinned', versionId: V4_ID } },
        version: 4,
        etag: '"etag-v4"',
        retentionState: 'pending_submission',
        holdId: '70000000-0000-4000-8000-000000000001',
        holdExpiresAt: '2026-12-18T02:00:00.000Z',
      });

    const fetchNodeSpy = vi
      .spyOn(fileApi, 'fetchNode')
      .mockResolvedValue(makeNode({ version: 4, currentVersionId: V4_ID, etag: '"etag-v4"' }));

    let apiRef!: ReturnType<typeof useFilesPicker>;
    function PickerHarness() {
      const picker = useFilesPicker({
        locationsById,
        resolveIntent,
        cancelIntent,
        onNotify,
      });
      apiRef = picker;
      return picker.pickerSession ? (
        <FilesPickerFooter
          picker={picker.pickerSession}
          pickedNodes={picker.pickedNodes}
          submitting={picker.pickerSubmitting}
          error={picker.pickerError}
          versionConflict={picker.versionConflict}
          onRefreshConflict={() => void picker.refreshConflictingNode()}
          onRemovePicked={picker.removePickedNode}
          onClearPicked={picker.clearPickedNodes}
          onCancel={() => void picker.handleCancelPicker()}
          onConfirm={() => void picker.handleConfirmPicker()}
        />
      ) : null;
    }

    const container = renderDom(<PickerHarness />);

    act(() => {
      apiRef.startPickerSession(SUBMISSION_INTENT);
    });
    act(() => {
      apiRef.togglePickedNode(makeNode());
    });

    // Chip displays explicit version badge V3
    expect(container.textContent).toContain('V3');

    // First confirm hits 409 VERSION_CONFLICT
    await act(async () => {
      await apiRef.handleConfirmPicker();
    });

    expect(createRefSpy).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        nodeId: NODE_ID,
        mode: 'pinned',
        purpose: 'submission',
        versionId: V3_ID,
        expectedEtag: '"etag-v3"',
        intentSessionId: 'intent-sub-v3',
      }),
      {
        idempotencyKey: createReferenceIdempotencyKey(
          'intent-sub-v3',
          NODE_ID,
          'submission',
          'pinned',
          V3_ID
        ),
      }
    );
    expect(container.querySelector('[data-testid="files-picker-version-conflict"]')).toBeNull();
    expect(document.body.querySelector('[data-testid="files-picker-version-conflict"]')).not.toBeNull();
    expect(resolveIntent).not.toHaveBeenCalled();

    // Click refresh conflict button -> loads V4 node and clears conflict
    const refreshBtn = document.body.querySelector<HTMLButtonElement>('[data-testid="picker-refresh-conflict-btn"]');
    expect(refreshBtn).not.toBeNull();
    await act(async () => {
      refreshBtn!.click();
    });
    expect(fetchNodeSpy).toHaveBeenCalledWith(NODE_ID);
    expect(document.body.querySelector('[data-testid="files-picker-version-conflict"]')).toBeNull();
    expect(container.textContent).toContain('V4');

    // Re-confirm submits exact V4 versionId + etag and resolves intent
    await act(async () => {
      await apiRef.handleConfirmPicker();
    });
    expect(createRefSpy).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        nodeId: NODE_ID,
        versionId: V4_ID,
        expectedEtag: '"etag-v4"',
      }),
      {
        idempotencyKey: createReferenceIdempotencyKey(
          'intent-sub-v3',
          NODE_ID,
          'submission',
          'pinned',
          V4_ID
        ),
      }
    );
    expect(resolveIntent).toHaveBeenCalledWith(
      expect.objectContaining({
        intentSessionId: 'intent-sub-v3',
        refs: [{ v: 1, resourceId: NODE_ID, revision: { mode: 'pinned', versionId: V4_ID } }],
      })
    );
  });

  it('releases staged submission holds automatically when resolveIntent fails', async () => {
    const locationsById = new Map([[PROJECT_LOC.id, PROJECT_LOC]]);
    const holdId = '70000000-0000-4000-8000-000000000099';
    vi.spyOn(fileApi, 'createFileReference').mockResolvedValue({
      ref: { v: 1, resourceId: NODE_ID, revision: { mode: 'pinned', versionId: V3_ID } },
      version: 3,
      etag: '"etag-v3"',
      retentionState: 'pending_submission',
      holdId,
      holdExpiresAt: '2026-12-18T02:00:00.000Z',
    });
    const releaseHoldSpy = vi.spyOn(fileApi, 'releaseSubmissionHold').mockResolvedValue({
      ok: true,
      holdId,
      status: 'released',
      retentionState: 'standard',
    });

    const resolveIntent = vi.fn(async () => {
      throw new Error('宿主业务表单提交失败');
    });

    let apiRef!: ReturnType<typeof useFilesPicker>;
    function Harness() {
      apiRef = useFilesPicker({
        locationsById,
        resolveIntent,
        cancelIntent: vi.fn(async () => {}),
        onNotify: vi.fn(),
      });
      return null;
    }

    renderDom(<Harness />);
    act(() => {
      apiRef.startPickerSession(SUBMISSION_INTENT);
    });
    act(() => {
      apiRef.togglePickedNode(makeNode());
    });

    await act(async () => {
      await apiRef.handleConfirmPicker();
    });

    expect(releaseHoldSpy).toHaveBeenCalledWith(holdId);
    expect(apiRef.pickerError).toContain('宿主业务表单提交失败');
  });

  it('annotates preview targets for retention-backed trashed submissions and pending holds', () => {
    const retainedRes: AvailableReferenceResolution = {
      status: 'available',
      ref: { v: 1, resourceId: NODE_ID, revision: { mode: 'pinned', versionId: V3_ID } },
      resolvedRevision: { mode: 'pinned', versionId: V3_ID },
      metadata: {
        id: NODE_ID,
        locationId: 'space.project',
        name: '3号隧洞工程地质剖面图.dwg',
        mimeType: 'application/octet-stream',
        extension: 'dwg',
        sizeBytes: 2048,
        sha256: 'a'.repeat(64),
        etag: '"etag-v3"',
        version: 3,
        versionId: V3_ID,
        retentionState: 'pinned_submission',
        sourceNodeStatus: 'trashed',
        accessibleViaRetention: true,
        createdAt: '2026-12-18T00:00:00.000Z',
        updatedAt: '2026-12-18T01:00:00.000Z',
        contentUrl: `/api/v1/files/${NODE_ID}/versions/${V3_ID}/content`,
        previewRepresentation: 'drawing',
        previewUrl: `/api/v1/files/${NODE_ID}/versions/${V3_ID}/preview/drawing`,
      },
      actions: ['preview', 'download'],
    };

    const preview = buildPreviewTargetFromResolvedReference(
      retainedRes,
      new Map([[PROJECT_LOC.id, PROJECT_LOC]])
    );
    expect(preview.sourceLabel).toContain('正式提资保留版本');
    expect(preview.sourceLabel).toContain('原文件在回收站');
    expect(preview.allowDownload).toBe(true);
  });
});

describe('P1-3 & P2-1 FileInspector CAD edit lock controls and version impact disclosure', () => {
  it('renders edit-lock checkout button, calls checkoutFile, and displays downstream review_needed impact', async () => {
    const checkoutSpy = vi.spyOn(fileApi, 'checkoutFile').mockResolvedValue({
      lock: {
        holderUserId: '10000000-0000-4000-8000-000000000001',
        holderLogin: 'geologist',
        holderDisplayName: '地质工程师张工',
        clientApp: 'files.workspace',
        clientHost: null,
        baseVersionId: V3_ID,
        reason: '',
        acquiredAt: '2026-12-18T01:00:00.000Z',
        renewedAt: '2026-12-18T01:00:00.000Z',
        expiresAt: '2026-12-18T02:00:00.000Z',
        ownedByMe: true,
      },
      lockToken: '80000000-0000-4000-8000-000000000001',
    });
    vi.spyOn(fileApi, 'fetchNodeChangeImpact').mockResolvedValue({
      upstreamNodeId: NODE_ID,
      upstreamName: '3号隧洞工程地质剖面图.dwg',
      latestVersion: 4,
      latestVersionId: V4_ID,
      impactedCount: 1,
      reviewNeededCount: 1,
      impactedDisciplines: ['水工专业'],
      impactedOwners: ['hydraulic'],
      items: [
        {
          dependencyId: '90000000-0000-4000-8000-000000000001',
          downstreamNodeId: '50000000-0000-4000-8000-000000000020',
          downstreamName: '3号隧洞衬砌结构图.dwg',
          downstreamLocationId: 'space.project',
          downstreamVersionId: null,
          downstreamDiscipline: '水工专业',
          ownerUserId: '10000000-0000-4000-8000-000000000002',
          ownerLogin: 'hydraulic',
          projectId: 'PROJ-HYD-01',
          relationType: 'design_input',
          pinnedUpstreamVersionId: V3_ID,
          pinnedUpstreamVersion: 3,
          upstreamBasisRetained: true,
          reviewRequired: true,
          reviewStatus: 'review_needed',
          outdated: true,
          note: '',
          updatedAt: '2026-12-18T01:30:00.000Z',
        },
      ],
    });
    const onChange = vi.fn(async () => {});

    const container = renderDom(
      <FileInspector
        node={makeNode()}
        location="水电设计项目空间"
        isManagedLocation
        onPreview={vi.fn()}
        onVersionUpload={vi.fn()}
        onVersionDownload={vi.fn()}
        onChange={onChange}
      />
    );

    // Edit lock section rendered with checkout button
    expect(container.querySelector('[data-testid="inspector-edit-lock-section"]')).not.toBeNull();
    const checkoutBtn = container.querySelector<HTMLButtonElement>('[data-testid="inspector-lock-checkout"]');
    expect(checkoutBtn).not.toBeNull();

    await act(async () => {
      checkoutBtn!.click();
    });
    expect(checkoutSpy).toHaveBeenCalledWith(
      NODE_ID,
      expect.objectContaining({ clientApp: 'files.workspace' }),
      expect.objectContaining({ ifMatch: '"etag-v3"' })
    );
    expect(onChange).toHaveBeenCalled();

    // Expand engineering impact disclosure and confirm downstream review_needed warning renders
    const impactToggle = container.querySelector<HTMLButtonElement>('[data-testid="inspector-impact-toggle"]');
    expect(impactToggle).not.toBeNull();
    await act(async () => {
      impactToggle!.click();
    });

    expect(container.textContent).toContain('3号隧洞衬砌结构图.dwg');
    expect(container.textContent).toContain('待复核');
    expect(container.textContent).toContain('水工专业');
  });
});
