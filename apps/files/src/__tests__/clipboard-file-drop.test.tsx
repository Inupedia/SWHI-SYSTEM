// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { serializeFilesForClipboard } from '@swhi/system-contracts';
import type {
  ActiveClipboardDrag,
  ClipboardDragStateHandler,
  ClipboardPasteHandler,
  WorkspaceClient,
} from '@swhi/system-sdk';

const copyNodeMock = vi.fn();

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api')>();
  return {
    ...actual,
    copyNode: (...args: unknown[]) => copyNodeMock(...args),
  };
});

import { useFileDrag } from '../features/browser/useFileDrag';
import { useFilesClipboardDropAndPaste } from '../features/file-operations/clipboardFileDrop';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('System Clipboard file drag-and-drop & paste into apps/files', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    copyNodeMock.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('copies dragged or pasted System Clipboard file-ref cards directly into the current directory or target subfolder', async () => {
    copyNodeMock
      .mockResolvedValueOnce({
        nodeId: '99999999-9999-4999-8999-999999999991',
        name: '溢洪道计算书.pdf',
      })
      .mockResolvedValueOnce({
        nodeId: '99999999-9999-4999-8999-999999999992',
        name: '溢洪道计算书 (1).pdf',
      })
      .mockResolvedValueOnce({
        nodeId: '99999999-9999-4999-8999-999999999993',
        name: '溢洪道计算书 (2).pdf',
      });

    const clipboardPayload = serializeFilesForClipboard([
      {
        id: '11111111-1111-4111-8111-111111111111',
        kind: 'file',
        name: '溢洪道计算书.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 256_000,
      },
    ])!;

    let activeDrag: ActiveClipboardDrag | null = null;
    let pasteHandler: ClipboardPasteHandler | null = null;
    let dragHandler: ClipboardDragStateHandler | null = null;
    const completeDropSpy = vi.fn().mockResolvedValue(undefined);
    const refreshNodes = vi.fn().mockResolvedValue(undefined);
    const refreshLocations = vi.fn().mockResolvedValue(undefined);
    const setSelectedId = vi.fn();
    const setDragOver = vi.fn();
    const toasts: string[] = [];

    const sdkClientRef = {
      current: {
        clipboard: {
          getActiveDrag: () => activeDrag,
          onDragStateChange: (fn: ClipboardDragStateHandler) => {
            dragHandler = fn;
            return () => {
              dragHandler = null;
            };
          },
          onPasteText: (fn: ClipboardPasteHandler) => {
            pasteHandler = fn;
            return () => {
              pasteHandler = null;
            };
          },
          completeDrop: completeDropSpy,
        },
      } as unknown as WorkspaceClient,
    };

    function FilesDropHarness({
      pickerMode = false,
      canWriteHere = true,
    }: {
      pickerMode?: boolean;
      canWriteHere?: boolean;
    }) {
      const clipboardDrop = useFilesClipboardDropAndPaste({
        sdkClientRef,
        hostConnected: true,
        pickerMode,
        hasInMemoryClipboard: false,
        canWriteHere,
        section: { kind: 'location', locationId: 'space.personal', parentId: null },
        parentId: null,
        currentDestination: { locationId: 'space.personal', parentId: null },
        setDragOver,
        enqueueUploadSources: vi.fn(),
        refreshNodes,
        refreshLocations,
        setSelectedId,
        notify: (m) => toasts.push(m),
      });
      const fileDrag = useFileDrag(vi.fn(), {
        activeClipboardDrag: clipboardDrop.activeClipboardDrag,
        canWriteDestination: () => !pickerMode,
        onCopyEntries: clipboardDrop.copyEntriesToDestination,
      });
      const subfolderProps = fileDrag.dropHandlers({
        locationId: 'space.personal',
        parentId: '77777777-7777-4777-8777-777777777777',
      });

      return (
        <div data-testid="files-shell-zone" {...clipboardDrop.shellDropProps}>
          <span data-testid="overlay-mode">{clipboardDrop.overlayMode}</span>
          <div
            data-testid="subfolder-row"
            onDragOver={subfolderProps.onDragOver}
            onDragLeave={subfolderProps.onDragLeave}
            onDrop={subfolderProps.onDrop}
            data-drop-target={subfolderProps['data-drop-target']}
          >
            水工结构子目录
          </div>
        </div>
      );
    }

    await act(async () => {
      root.render(<FilesDropHarness />);
    });
    expect(dragHandler).not.toBeNull();
    expect(setDragOver).not.toHaveBeenCalledWith(true);

    // 1. Host pointer-drag entering Files window (`onDragStateChange` WITHOUT any DOM `dragover`) lights up copy overlay
    activeDrag = {
      active: true,
      kind: 'file-ref',
      previewText: '溢洪道计算书.pdf',
      text: clipboardPayload,
    };
    await act(async () => {
      dragHandler?.(activeDrag!);
    });
    expect(setDragOver).toHaveBeenCalledWith(true);
    expect(container.querySelector('[data-testid="overlay-mode"]')?.textContent).toBe(
      'clipboard-copy'
    );

    const shellZone = container.querySelector<HTMLElement>('[data-testid="files-shell-zone"]')!;
    const subfolderRow = container.querySelector<HTMLElement>('[data-testid="subfolder-row"]')!;

    const shellDrop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(shellDrop, 'dataTransfer', {
      value: {
        types: ['text/plain'],
        files: [],
        getData: (mime: string) => (mime === 'text/plain' ? clipboardPayload : ''),
      },
    });
    await act(async () => {
      shellZone.dispatchEvent(shellDrop);
    });

    expect(copyNodeMock).toHaveBeenCalledWith(
      '11111111-1111-4111-8111-111111111111',
      { locationId: 'space.personal', parentId: null },
      'keepBoth',
      undefined
    );
    expect(refreshNodes).toHaveBeenCalledTimes(1);
    expect(setSelectedId).toHaveBeenCalledWith('99999999-9999-4999-8999-999999999991');
    expect(completeDropSpy).toHaveBeenCalledTimes(1);
    expect(toasts.at(-1)).toBe('已复制「溢洪道计算书.pdf」到此目录');

    // 2. Re-start drag and drop directly onto a specific subfolder row!
    activeDrag = {
      active: true,
      kind: 'file-ref',
      previewText: '溢洪道计算书.pdf',
      text: clipboardPayload,
    };
    await act(async () => {
      dragHandler?.(activeDrag!);
    });

    const folderDragOver = new Event('dragover', { bubbles: true, cancelable: true });
    Object.defineProperty(folderDragOver, 'dataTransfer', {
      value: { types: ['text/plain'], files: [], dropEffect: 'none' },
    });
    await act(async () => {
      subfolderRow.dispatchEvent(folderDragOver);
    });
    expect(folderDragOver.defaultPrevented).toBe(true);
    expect(subfolderRow.getAttribute('data-drop-target')).toBe('true');

    const folderDrop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(folderDrop, 'dataTransfer', {
      value: { types: ['text/plain'], files: [], getData: () => '' },
    });
    await act(async () => {
      subfolderRow.dispatchEvent(folderDrop);
    });
    expect(copyNodeMock).toHaveBeenLastCalledWith(
      '11111111-1111-4111-8111-111111111111',
      {
        locationId: 'space.personal',
        parentId: '77777777-7777-4777-8777-777777777777',
      },
      'keepBoth',
      undefined
    );

    // 3. Clicking a file card in System Clipboard Shelf triggers sdk.clipboard.onPasteText -> copies into current folder
    await act(async () => {
      const handled = pasteHandler?.({ text: clipboardPayload, kind: 'file-ref' });
      expect(handled).toBe(true);
    });
    expect(copyNodeMock).toHaveBeenCalledTimes(3);

    // 4. Hovering subfolder then canceling drag (`active: false`) clears `data-drop-target`, and `pickerMode: true` blocks drops
    activeDrag = {
      active: true,
      kind: 'file-ref',
      previewText: '溢洪道计算书.pdf',
      text: clipboardPayload,
    };
    await act(async () => {
      dragHandler?.(activeDrag!);
    });
    await act(async () => {
      subfolderRow.dispatchEvent(folderDragOver);
    });
    expect(subfolderRow.getAttribute('data-drop-target')).toBe('true');
    await act(async () => {
      activeDrag = null;
      dragHandler?.({ active: false });
    });
    expect(subfolderRow.getAttribute('data-drop-target')).toBeNull();

    // Picker mode must reject clipboard dragover & onPasteText drop
    activeDrag = {
      active: true,
      kind: 'file-ref',
      previewText: '溢洪道计算书.pdf',
      text: clipboardPayload,
    };
    await act(async () => {
      root.render(<FilesDropHarness pickerMode />);
    });
    const pickerZone = container.querySelector<HTMLElement>('[data-testid="files-shell-zone"]')!;
    const pickerDragOver = new Event('dragover', { bubbles: true, cancelable: true });
    Object.defineProperty(pickerDragOver, 'dataTransfer', {
      value: { types: ['text/plain'], files: [], dropEffect: 'none' },
    });
    await act(async () => {
      pickerZone.dispatchEvent(pickerDragOver);
    });
    expect(pickerDragOver.defaultPrevented).toBe(false);
    await act(async () => {
      expect(pasteHandler?.({ text: clipboardPayload, kind: 'file-ref' })).toBe(false);
    });
    expect(copyNodeMock).toHaveBeenCalledTimes(3);

    // Read-only view surfaces actionable toast when a file card is dropped via Host pointer drag
    await act(async () => {
      root.render(<FilesDropHarness canWriteHere={false} />);
    });
    await act(async () => {
      expect(pasteHandler?.({ text: clipboardPayload, kind: 'file-ref' })).toBe(true);
    });
    expect(toasts.at(-1)).toContain('当前视图为只读');
    expect(copyNodeMock).toHaveBeenCalledTimes(3);
  });
});
