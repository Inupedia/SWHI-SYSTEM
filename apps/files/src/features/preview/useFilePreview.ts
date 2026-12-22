import { useCallback, useEffect, useState } from 'react';
import type { FileNode, StorageLocation } from '@swhi/system-contracts';
import {
  getFileContentUrl,
  getFilePreviewUrl,
  getFileVersionContentUrl,
  getFileVersionPreviewUrl,
} from '../../api';
import { resolveFileHandler } from '../../file-handlers';
import type { LocalEntry } from '../../local-fs';
import type { Directory } from '../navigator/useFilesNavigation';
import type { PreviewTarget } from './types';

export interface UseFilePreviewOptions {
  transferOwner: string | null;
  section: Directory;
  locations: StorageLocation[];
  nodes: FileNode[];
  localVisibleEntries: LocalEntry[];
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
  navigate: (directory: Directory) => void;
  navigateLocal: (path?: string, mountId?: string) => void;
  findAdjacentImage: (id: string, direction: -1 | 1, signal: AbortSignal) => Promise<FileNode | null>;
  focusNode: (id: string) => Promise<void>;
  notify: (message: string) => void;
}

export function useFilePreview({
  transferOwner,
  section,
  locations,
  nodes,
  localVisibleEntries,
  selectedId,
  setSelectedId,
  navigate,
  navigateLocal,
  findAdjacentImage,
  focusNode,
  notify,
}: UseFilePreviewOptions) {
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [previewMode, setPreviewMode] = useState<'quick' | 'document'>('quick');
  const [localObjectUrl, setLocalObjectUrl] = useState<string | null>(null);
  const [thumbnailFrames, setThumbnailFrames] = useState(() => new Map<string, string>());

  // Revoke previous local ObjectURL when preview closes or changes
  useEffect(() => {
    return () => {
      if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
    };
  }, [localObjectUrl]);

  useEffect(() => {
    setThumbnailFrames(new Map());
    setPreviewTarget(null);
    setLocalObjectUrl(null);
  }, [transferOwner]);

  const thumbnailKey = previewTarget?.thumbnailKey;
  const rememberPreviewFrame = useCallback((image: string) => {
    if (!thumbnailKey || !transferOwner) return;
    setThumbnailFrames((previous) => {
      const frames = new Map(previous);
      frames.delete(thumbnailKey);
      frames.set(thumbnailKey, image);
      if (frames.size > 64) frames.delete(frames.keys().next().value!);
      return frames;
    });
  }, [thumbnailKey, transferOwner]);

  const clearPreview = useCallback(() => {
    setPreviewTarget(null);
    setLocalObjectUrl(null);
  }, []);

  const inRecentView = section.kind === 'smart' && section.view === 'recent';

  const openRemotePreview = useCallback(
    (node: FileNode, mode: 'quick' | 'document' = 'quick') => {
      if (!node.capabilities.includes('open')) {
        notify('此项目当前无法打开。');
        return;
      }
      if (node.kind === 'folder') {
        navigate({ kind: 'location', locationId: node.locationId, parentId: node.id });
        return;
      }
      setLocalObjectUrl(null);
      setPreviewMode(mode);
      const locName = locations.find((l) => l.id === node.locationId)?.name ?? node.locationId;
      const renderer = resolveFileHandler(node.extension, node.mimeType)?.renderer;
      const pinnedVer = node.pinnedVersionId ?? undefined;
      setPreviewTarget({
        id: node.id,
        name: node.name,
        extension: node.extension,
        mimeType: node.mimeType,
        sizeBytes: node.sizeBytes,
        sourceLabel: node.readOnly ? `${locName} · 只读` : locName,
        readOnly: !node.capabilities.includes('rename'),
        contentUrl: pinnedVer
          ? getFileVersionContentUrl(node.id, pinnedVer, {
              recordRecent: !inRecentView || renderer !== 'image',
            })
          : getFileContentUrl(node.id, { recordRecent: !inRecentView || renderer !== 'image' }),
        ...(pinnedVer
          ? { directDownloadUrl: getFileVersionContentUrl(node.id, pinnedVer, { download: true }) }
          : {}),
        allowDownload: node.capabilities.includes('download'),
        accessTier: node.accessTier,
        watermark: node.watermark,
        watermarkText: node.watermarkText ?? null,
        versionId: pinnedVer,
        officePreviewUrl:
          renderer === 'office' || renderer === 'worksheet'
            ? pinnedVer
              ? getFileVersionPreviewUrl(node.id, pinnedVer, 'office')
              : getFilePreviewUrl(node.id, 'office')
            : undefined,
        worksheetPreviewUrl:
          renderer === 'worksheet'
            ? pinnedVer
              ? getFileVersionPreviewUrl(node.id, pinnedVer, 'worksheet')
              : getFilePreviewUrl(node.id, 'worksheet')
            : undefined,
        drawingPreviewUrl:
          renderer === 'cad' && node.extension === 'dwg'
            ? pinnedVer
              ? getFileVersionPreviewUrl(node.id, pinnedVer, 'drawing')
              : getFilePreviewUrl(node.id, 'drawing')
            : undefined,
        thumbnailKey: renderer === 'cad' || renderer === 'bim' ? `${node.id}:${node.etag ?? node.updatedAt}` : undefined,
        resourceRefJson: JSON.stringify(node.resourceRef, null, 2),
        sha256: node.sha256,
      });
    },
    [inRecentView, locations, navigate, notify]
  );

  const openDirectPreview = useCallback(
    (target: PreviewTarget, mode: 'quick' | 'document' = 'quick') => {
      setLocalObjectUrl(null);
      setPreviewMode(mode);
      setPreviewTarget(target);
    },
    []
  );

  const openLocalPreview = useCallback(
    (entry: LocalEntry, mode: 'quick' | 'document' = 'quick') => {
      if (entry.kind === 'folder') {
        navigateLocal(entry.relativePath);
        return;
      }
      if (!entry.file) return;
      const url = URL.createObjectURL(entry.file);
      setLocalObjectUrl(url);
      setPreviewMode(mode);
      setPreviewTarget({
        id: entry.id,
        name: entry.name,
        extension: entry.extension,
        mimeType: entry.mimeType,
        sizeBytes: entry.sizeBytes,
        sourceLabel: '本地电脑 · 原件未上传',
        readOnly: true,
        contentUrl: url,
        isLocalFile: true,
        localFile: entry.file,
      });
    },
    [navigateLocal]
  );

  const stepImage = useCallback(async (direction: -1 | 1, signal: AbortSignal) => {
    if (!previewTarget) return false;
    if (previewTarget.isLocalFile) {
      const images = localVisibleEntries.filter((item) =>
        item.file && resolveFileHandler(item.extension, item.mimeType)?.renderer === 'image');
      const index = images.findIndex((item) => item.id === previewTarget.id);
      const adjacent = index < 0 ? undefined : images[index + direction];
      if (!adjacent) return false;
      setSelectedId(adjacent.id);
      openLocalPreview(adjacent, 'document');
      return true;
    }
    const adjacent = await findAdjacentImage(previewTarget.id, direction, signal);
    signal.throwIfAborted();
    if (!adjacent) return false;
    setSelectedId(adjacent.id);
    openRemotePreview(adjacent, 'document');
    return true;
  }, [findAdjacentImage, localVisibleEntries, openLocalPreview, openRemotePreview, previewTarget, setSelectedId]);

  const stepQuickLook = useCallback(
    (direction: -1 | 1) => {
      if (!previewTarget) return false;
      if (previewTarget.isLocalFile) {
        const previewable = localVisibleEntries.filter((entry) => entry.kind === 'file' && Boolean(entry.file));
        const index = previewable.findIndex((entry) => entry.id === previewTarget.id);
        const adjacent = index < 0 ? undefined : previewable[index + direction];
        if (!adjacent) return false;
        setSelectedId(adjacent.id);
        openLocalPreview(adjacent, 'quick');
        return true;
      }
      const previewable = nodes.filter((node) => node.kind === 'file' && node.capabilities.includes('preview'));
      const index = previewable.findIndex((node) => node.id === previewTarget.id);
      const adjacent = index < 0 ? undefined : previewable[index + direction];
      if (!adjacent) return false;
      setSelectedId(adjacent.id);
      openRemotePreview(adjacent, 'quick');
      return true;
    },
    [localVisibleEntries, nodes, openLocalPreview, openRemotePreview, previewTarget, setSelectedId]
  );

  const quickLookAdjacent = (() => {
    if (!previewTarget) return { prev: false, next: false };
    if (previewTarget.isLocalFile) {
      const previewable = localVisibleEntries.filter((entry) => entry.kind === 'file' && Boolean(entry.file));
      const index = previewable.findIndex((entry) => entry.id === previewTarget.id);
      return { prev: index > 0, next: index >= 0 && index + 1 < previewable.length };
    }
    const previewable = nodes.filter((node) => node.kind === 'file' && node.capabilities.includes('preview'));
    const index = previewable.findIndex((node) => node.id === previewTarget.id);
    return { prev: index > 0, next: index >= 0 && index + 1 < previewable.length };
  })();

  const closePreview = useCallback(() => {
    if (previewTarget && !previewTarget.isLocalFile && selectedId === previewTarget.id &&
        !nodes.some((item) => item.id === selectedId)) {
      void focusNode(selectedId);
    }
    clearPreview();
  }, [clearPreview, focusNode, nodes, previewTarget, selectedId]);

  const getThumbnail = useCallback(
    (node: FileNode) => thumbnailFrames.get(`${node.id}:${node.etag ?? node.updatedAt}`),
    [thumbnailFrames]
  );

  return {
    previewTarget,
    previewMode,
    setPreviewMode,
    openRemotePreview,
    openDirectPreview,
    openLocalPreview,
    stepImage,
    stepQuickLook,
    canStepQuickLookPrev: quickLookAdjacent.prev,
    canStepQuickLookNext: quickLookAdjacent.next,
    closePreview,
    clearPreview,
    rememberPreviewFrame,
    getThumbnail,
  };
}
