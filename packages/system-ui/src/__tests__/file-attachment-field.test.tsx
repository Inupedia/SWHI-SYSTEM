// @vitest-environment jsdom
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { FileAttachmentController, FileAttachmentItem } from '@swhi/system-contracts';
import { FileAttachmentField } from '../index';

const RES_ID = '11111111-1111-4111-8111-111111111111';
const VER_3_ID = '33333333-3333-4333-8333-333333333333';
const HOLD_ID = '99999999-9999-4999-8999-999999999999';

describe('FileAttachmentField unified attachment component', () => {
  it('supports picking from Files, Quick Look preview on click, Reveal in Files, and hold release on detach', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const previewSpy = vi.fn();
    const revealSpy = vi.fn();
    const releaseHoldSpy = vi.fn().mockResolvedValue(undefined);
    const pickedItem: FileAttachmentItem = {
      key: `ref:${RES_ID}:${VER_3_ID}`,
      ref: { v: 1, resourceId: RES_ID, revision: { mode: 'pinned', versionId: VER_3_ID } },
      holdId: HOLD_ID,
      ossId: '1868999000111222333',
      syncStatus: 'synced',
      name: '引大济岷地质剖面图_V3.dwg',
      sizeBytes: 1024 * 512,
      version: 3,
      versionId: VER_3_ID,
      retentionState: 'pinned_submission',
      status: 'available',
    };

    const controller: FileAttachmentController = {
      canPickFromFiles: true,
      canPreviewInQuickLook: true,
      canRevealInFiles: true,
      uploadFile: vi.fn(),
      pickFromFiles: vi.fn().mockResolvedValue([pickedItem]),
      previewItem: previewSpy,
      revealItem: revealSpy,
      releaseHold: releaseHoldSpy,
    };

    let currentItems: FileAttachmentItem[] = [];
    const renderField = () => {
      root.render(
        <FileAttachmentField
          value={currentItems}
          onChange={(next) => {
            currentItems = next;
            renderField();
          }}
          controller={controller}
          projectId="proj-ydjm"
          category="submission"
          purpose="submission"
        />
      );
    };

    await act(async () => {
      renderField();
    });

    const pickBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('从 Files 选择')
    );
    expect(pickBtn).toBeDefined();

    await act(async () => {
      pickBtn?.click();
    });
    expect(controller.pickFromFiles).toHaveBeenCalledWith({
      purpose: 'submission',
      projectId: 'proj-ydjm',
      category: 'submission',
      multiple: true,
      accept: undefined,
    });
    expect(currentItems).toHaveLength(1);
    expect(container.textContent).toContain('引大济岷地质剖面图_V3.dwg');
    expect(container.textContent).toContain('V3');
    expect(container.textContent).toContain('锁定版本');
    expect(container.textContent).toContain('企业 OSS 已同步');

    // Click filename opens Quick Look
    const titleBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('引大济岷地质剖面图_V3.dwg')
    );
    await act(async () => {
      titleBtn?.click();
    });
    expect(previewSpy).toHaveBeenCalledTimes(1);

    // Click Reveal button
    const revealBtn = container.querySelector('button[aria-label*="在 Files 中定位"]') as HTMLButtonElement | null;
    await act(async () => {
      revealBtn?.click();
    });
    expect(revealSpy).toHaveBeenCalledTimes(1);

    // Detach releases unconfirmed submission hold without deleting original file
    const detachBtn = container.querySelector('button[aria-label*="移除附件"]') as HTMLButtonElement | null;
    await act(async () => {
      detachBtn?.click();
    });
    expect(releaseHoldSpy).toHaveBeenCalledWith(HOLD_ID);
    expect(currentItems).toHaveLength(0);

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });
});
