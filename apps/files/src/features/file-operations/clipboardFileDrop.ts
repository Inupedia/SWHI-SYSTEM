import React, { useCallback, useEffect, useState } from 'react';
import {
  SWHI_CLIPBOARD_FILE_DRAG_MIME,
  parseClipboardNodesFromText,
  type FileClipboardEntry,
} from '@swhi/system-contracts';
import type { ActiveClipboardDrag, WorkspaceClient } from '@swhi/system-sdk';
import { copyNode } from '../../api';
import type { Directory } from '../navigator/useFilesNavigation';
import { readDroppedUploads, type UploadSource } from '../transfers/directoryUploads';
import type { FileDestination } from './DestinationDialog';

export function isClipboardFileDragEvent(
  dt: DataTransfer | null | undefined,
  activeClipboardDrag: ActiveClipboardDrag | null
): boolean {
  if (activeClipboardDrag?.kind === 'file-ref') return true;
  const types = Array.from(dt?.types ?? []);
  return types.includes(SWHI_CLIPBOARD_FILE_DRAG_MIME);
}

export function extractDroppedClipboardEntries(
  dt: DataTransfer | null | undefined,
  activeClipboardDrag: ActiveClipboardDrag | null
): FileClipboardEntry[] | null {
  const raw = dt?.getData('text/plain') || activeClipboardDrag?.text || '';
  return raw ? parseClipboardNodesFromText(raw) : null;
}

export async function copyClipboardEntriesToDestination(params: {
  entries: readonly FileClipboardEntry[];
  destination: FileDestination;
  refreshNodes: () => Promise<void>;
  refreshLocations: () => Promise<void>;
  setSelectedId: (id: string | null) => void;
  notify: (message: string) => void;
  onCompleteClipboardDrop?: () => void;
}): Promise<void> {
  const {
    entries,
    destination,
    refreshNodes,
    refreshLocations,
    setSelectedId,
    notify,
    onCompleteClipboardDrop,
  } = params;
  if (entries.length === 0) return;

  onCompleteClipboardDrop?.();

  let completed = 0;
  let lastNodeId: string | null = null;
  let lastNodeName = '';
  const failed: string[] = [];

  for (const entry of entries) {
    try {
      const created = await copyNode(
        entry.resourceId,
        destination,
        'keepBoth',
        entry.versionId ?? undefined
      );
      completed += 1;
      lastNodeId = created.nodeId;
      lastNodeName = created.name;
    } catch (err) {
      const reason = err instanceof Error && err.message ? `（${err.message}）` : '';
      failed.push(`${entry.name}${reason}`);
    }
  }

  if (completed > 0) {
    await Promise.all([refreshNodes(), refreshLocations()]);
    if (lastNodeId) setSelectedId(lastNodeId);
    if (completed === 1 && failed.length === 0) {
      notify(`已复制「${lastNodeName}」到此目录`);
    } else if (failed.length === 0) {
      notify(`已复制 ${completed} 项到此目录`);
    } else {
      notify(`已复制 ${completed} 项，失败 ${failed.length} 项：${failed[0]}`);
    }
  } else if (failed.length > 0) {
    notify(`复制失败：${failed[0]}${failed.length > 1 ? ` 等 ${failed.length} 项` : ''}`);
  }
}

function isTextEditingElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target.isContentEditable
  );
}

export function useFilesClipboardDropAndPaste(params: {
  sdkClientRef: React.RefObject<WorkspaceClient | null>;
  hostConnected: boolean;
  pickerMode: boolean;
  hasInMemoryClipboard: boolean;
  canWriteHere: boolean;
  section: Directory;
  parentId: string | null;
  currentDestination: FileDestination | null;
  setDragOver: (next: boolean) => void;
  enqueueUploadSources: (sources: UploadSource[], destination: FileDestination) => void;
  refreshNodes: () => Promise<void>;
  refreshLocations: () => Promise<void>;
  setSelectedId: (id: string | null) => void;
  notify: (message: string) => void;
}) {
  const {
    sdkClientRef,
    hostConnected,
    pickerMode,
    hasInMemoryClipboard,
    canWriteHere,
    section,
    parentId,
    currentDestination,
    setDragOver,
    enqueueUploadSources,
    refreshNodes,
    refreshLocations,
    setSelectedId,
    notify,
  } = params;

  const [activeClipboardDrag, setActiveClipboardDrag] = useState<ActiveClipboardDrag | null>(
    () => sdkClientRef.current?.clipboard.getActiveDrag?.() ?? null
  );
  const [overlayMode, setOverlayMode] = useState<'upload' | 'clipboard-copy'>('upload');

  const completeClipboardDrop = useCallback(() => {
    setActiveClipboardDrag(null);
    void sdkClientRef.current?.clipboard.completeDrop?.();
  }, [sdkClientRef]);

  const copyEntriesToDestination = useCallback(
    (entries: readonly FileClipboardEntry[], destination: FileDestination) => {
      setDragOver(false);
      void copyClipboardEntriesToDestination({
        entries,
        destination,
        refreshNodes,
        refreshLocations,
        setSelectedId,
        notify,
        onCompleteClipboardDrop: completeClipboardDrop,
      });
    },
    [completeClipboardDrop, notify, refreshLocations, refreshNodes, setDragOver, setSelectedId]
  );

  useEffect(() => {
    const sdk = sdkClientRef.current;
    if (!sdk || !hostConnected) {
      setActiveClipboardDrag(null);
      setDragOver(false);
      return;
    }
    const canShowCopyOverlay = !pickerMode && canWriteHere && section.kind === 'location';
    const initialDrag = sdk.clipboard.getActiveDrag?.() ?? null;
    setActiveClipboardDrag(initialDrag);
    if (initialDrag?.kind === 'file-ref' && canShowCopyOverlay) {
      setOverlayMode('clipboard-copy');
      setDragOver(true);
    }
    const unsubDrag = sdk.clipboard.onDragStateChange?.((state) => {
      if (state.active) {
        setActiveClipboardDrag(state);
        if (state.kind === 'file-ref' && canShowCopyOverlay) {
          setOverlayMode('clipboard-copy');
          setDragOver(true);
        }
      } else {
        setActiveClipboardDrag(null);
        setDragOver(false);
      }
    });
    const unsubPaste = sdk.clipboard.onPasteText((payload) => {
      const entries = parseClipboardNodesFromText(payload.text);
      if (!entries || entries.length === 0) return false;
      if (pickerMode) return false;
      if (!canWriteHere || !currentDestination) {
        setDragOver(false);
        notify('当前视图为只读，请先打开「个人空间」等可写文件夹后再拖入或粘贴文件');
        return true;
      }
      copyEntriesToDestination(entries, currentDestination);
      return true;
    });
    return () => {
      unsubDrag?.();
      unsubPaste();
    };
  }, [
    canWriteHere,
    copyEntriesToDestination,
    currentDestination,
    hostConnected,
    notify,
    pickerMode,
    sdkClientRef,
    section.kind,
    setDragOver,
  ]);

  useEffect(() => {
    if (pickerMode || !canWriteHere || !currentDestination || hasInMemoryClipboard) return;
    const onWindowPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented || isTextEditingElement(e.target) || isTextEditingElement(document.activeElement)) {
        return;
      }
      const text = e.clipboardData?.getData('text/plain') ?? '';
      const entries = text ? parseClipboardNodesFromText(text) : null;
      if (!entries || entries.length === 0) return;
      e.preventDefault();
      copyEntriesToDestination(entries, currentDestination);
    };
    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, [canWriteHere, copyEntriesToDestination, currentDestination, hasInMemoryClipboard, pickerMode]);

  const shellDropProps = {
    onDragOver: (e: React.DragEvent<HTMLDivElement>) => {
      if (pickerMode || !canWriteHere || section.kind !== 'location') return;
      const isNativeFiles = e.dataTransfer.types.includes('Files');
      const isClipFile = isClipboardFileDragEvent(e.dataTransfer, activeClipboardDrag);
      if (!isNativeFiles && !isClipFile) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      setOverlayMode(isClipFile && !isNativeFiles ? 'clipboard-copy' : 'upload');
      setDragOver(true);
    },
    onDragLeave: (e: React.DragEvent<HTMLDivElement>) => {
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
      setDragOver(false);
    },
    onDrop: (e: React.DragEvent<HTMLDivElement>) => {
      setDragOver(false);
      if (pickerMode || !canWriteHere || section.kind !== 'location') return;
      const destination = { locationId: section.locationId, parentId };
      if (e.dataTransfer.types.includes('Files') && e.dataTransfer.files.length > 0) {
        e.preventDefault();
        void readDroppedUploads(e.dataTransfer)
          .then((sources) => {
            if (!sources.length) return;
            enqueueUploadSources(sources, destination);
            notify(`已加入上传队列，共 ${sources.length} 项`);
          })
          .catch((error: unknown) =>
            notify(error instanceof Error ? error.message : '无法读取拖入的文件夹')
          );
        return;
      }
      const entries = extractDroppedClipboardEntries(e.dataTransfer, activeClipboardDrag);
      if (entries && entries.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        copyEntriesToDestination(entries, destination);
      }
    },
  };

  const openClipboardShelf = useCallback(() => {
    void sdkClientRef.current?.clipboard.open().catch(() => {});
  }, [sdkClientRef]);

  return {
    activeClipboardDrag,
    overlayMode,
    hostConnected,
    openClipboardShelf,
    copyEntriesToDestination,
    shellDropProps,
  };
}
