// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { FileRef } from '@swhi/system-contracts';
import { resolveResources } from '../api';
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
