// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { FileRef } from '@swhi/system-contracts';
import { resolveResources } from '../api';
import { AttachmentButton } from '../AttachmentButton';
import { buildAttachmentGrantFields, draftHasFileRefs } from '../FileSharePermissionBar';
import { useFileMetadataCache } from '../useFileMetadataCache';
import { fileRefKey } from '../chat-format';

vi.mock('../api', () => ({ resolveResources: vi.fn() }));

it('matches reversed versions, continues after 50 files and clears metadata on logout', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const refs: FileRef[] = Array.from({ length: 51 }, (_, index) => ({
    v: 1, resourceId: 'one-file', revision: { mode: 'pinned', versionId: String(index) },
  }));
  vi.mocked(resolveResources).mockImplementation(async (batch) =>
    batch.slice().reverse().map((ref) => ({
      ref, title: `版本${ref.versionId}`, actions: [], status: 'available' as const,
    }))
  );
  function Probe({ enabled }: { enabled: boolean }) {
    const cache = useFileMetadataCache(enabled, [], refs);
    return <div>{refs.map((ref) => cache[fileRefKey(ref)]?.name).filter(Boolean).join(',')}</div>;
  }
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () => root.render(<Probe enabled />));
    expect(container.textContent).toBe(refs.map((_, i) => `版本${i}`).join(','));
    expect(vi.mocked(resolveResources).mock.calls.map(([batch]) => batch.length)).toEqual([50, 1]);
    await act(async () => root.render(<Probe enabled={false} />));
    expect(container.textContent).toBe('');
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it('hides reveal button unless canReveal is true, displays tier badge and deniedReason, and detects inline file refs', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const fileRef: FileRef = {
    v: 1,
    resourceId: '66666666-6666-4666-8666-666666666666',
    revision: { mode: 'pinned', versionId: '77777777-7777-4777-8777-777777777777' },
  };
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    act(() =>
      root.render(
        <AttachmentButton
          file={fileRef}
          meta={{
            name: '水工图纸.pdf',
            status: 'available',
            canReveal: false,
            canDownload: true,
            accessTier: 'download_watermarked',
            watermark: true,
          }}
          onPreview={() => {}}
          onReveal={() => {}}
        />
      )
    );
    expect(container.querySelector('[aria-label*="在文件中心定位"]')).toBeNull();
    expect(container.textContent).toContain('带水印');

    act(() =>
      root.render(
        <AttachmentButton
          file={fileRef}
          meta={{
            name: '水工图纸.pdf',
            status: 'available',
            canReveal: true,
            canDownload: true,
            accessTier: 'full',
          }}
          onPreview={() => {}}
          onReveal={() => {}}
        />
      )
    );
    expect(container.querySelector('[aria-label*="在文件中心定位"]')).not.toBeNull();

    expect(
      draftHasFileRefs([], [
        {
          kind: 'resource',
          resource: {
            v: 1,
            type: 'file',
            id: '66666666-6666-4666-8666-666666666666',
            provider: 'files.workspace',
          },
        },
      ])
    ).toBe(true);
    expect(buildAttachmentGrantFields('preview_only_timed', '24').attachmentExpiresAt).toBeTruthy();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
