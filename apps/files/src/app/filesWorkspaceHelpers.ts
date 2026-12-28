import { useEffect, useRef } from 'react';
import {
  MAX_CONTEXT_SELECTION_IDS,
  type FileNode,
  type FilesPickPurpose,
  type StorageLocation,
  type WorkspaceContextRef,
} from '@swhi/system-contracts';
import type { Directory, smartViewLabels } from '../features/navigator/useFilesNavigation';
import type { LocalMountState } from '../local-fs';

export const defaultSortLabels: Partial<Record<keyof typeof smartViewLabels, string>> = {
  shared: '按共享时间',
  recent: '按访问时间',
  trash: '按删除时间',
};

export function triggerDirectDownload(url: string, fileName: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
}

export function buildSortOptions(
  defaultSortLabel: string | undefined,
  section: Directory
): { value: string; label: string }[] {
  const opts: { value: string; label: string }[] = [
    { value: 'updated', label: '按更新时间' },
    { value: 'name', label: '按名称' },
    { value: 'size', label: '按大小' },
  ];
  if (defaultSortLabel) opts.push({ value: 'view-default', label: defaultSortLabel });
  if (section.kind === 'smart' && section.view === 'search') {
    opts.push({ value: 'relevance', label: '相关性' });
  }
  return opts;
}

export function resolveCurrentPageTitle(params: {
  section: Directory;
  localMount?: LocalMountState;
  breadcrumbs: ReadonlyArray<{ id: string | null; name: string }>;
  currentLocation: StorageLocation | null;
}): string {
  const { section, localMount, breadcrumbs, currentLocation } = params;
  if (section.kind === 'local') {
    return localMount ? `本地电脑 · ${localMount.rootName}` : '本地电脑';
  }
  if (section.kind === 'smart') {
    return section.label;
  }
  if (breadcrumbs.length > 0) {
    return breadcrumbs[breadcrumbs.length - 1]!.name;
  }
  return currentLocation?.name ?? '文件资源';
}

export function resolvePickerIneligibleHint(
  pickerSession: { purpose: FilesPickPurpose } | null,
  section: Directory,
  currentLocation: StorageLocation | null
): string | null {
  if (!pickerSession) return null;
  if (section.kind === 'local') {
    return pickerSession.purpose === 'submission'
      ? '正式提资不支持本地电脑目录中的未托管文件，请切换到企业托管空间。'
      : '本地电脑目录中的文件未托管，请切换到企业托管空间进行选择。';
  }
  if (section.kind === 'smart' && section.view === 'trash') {
    return '回收站中的非活跃文件不可选择，请切换到企业托管空间。';
  }
  if (section.kind === 'location' && currentLocation?.mode === 'external_ro') {
    return pickerSession.purpose === 'submission'
      ? '正式提资仅支持企业托管空间活跃文件，不支持 NAS 只读来源。'
      : 'NAS 只读来源暂不支持生成跨应用引用，请切换到企业托管空间。';
  }
  return null;
}

export function buildFilesWorkspaceContextRef(params: {
  section: Directory;
  currentLocation: StorageLocation | null;
  breadcrumbs: ReadonlyArray<{ id: string | null; name: string }>;
  canWriteHere: boolean;
  selectedNodes: ReadonlyArray<FileNode>;
}): WorkspaceContextRef | null {
  const { section, currentLocation, breadcrumbs, canWriteHere, selectedNodes } = params;
  if (section.kind === 'local') return null;

  const locationId = section.kind === 'location' ? section.locationId : selectedNodes[0]?.locationId;
  const locationName = (currentLocation?.name ?? '').slice(0, 80);
  const folderId = section.kind === 'location' ? section.parentId ?? null : null;
  const folderPath = breadcrumbs
    .map((b) => b.name)
    .filter(Boolean)
    .join(' / ')
    .slice(0, 150);

  if (selectedNodes.length > 0) {
    const first = selectedNodes[0]!;
    const fullSelectionIds = selectedNodes
      .slice(0, MAX_CONTEXT_SELECTION_IDS)
      .map((n) => n.id);
    const selectionTruncated = selectedNodes.length > MAX_CONTEXT_SELECTION_IDS;
    const label =
      selectedNodes.length === 1
        ? first.name.slice(0, 110)
        : `已选 ${selectedNodes.length} 项（${first.name.slice(0, 48)} 等）`;
    const attrs: Record<string, string | number | boolean> = {
      selectedCount: selectedNodes.length,
      selectedIds: selectedNodes
        .slice(0, 4)
        .map((n) => n.id)
        .join(','),
      selectedNames: selectedNodes
        .slice(0, 4)
        .map((n) => n.name)
        .join('、')
        .slice(0, 150),
      canWrite: canWriteHere,
    };
    if (locationId) attrs.locationId = locationId.slice(0, 64);
    if (locationName) attrs.locationName = locationName;
    if (folderId) attrs.folderId = folderId;
    if (folderPath) attrs.folderPath = folderPath;

    return {
      type: 'files.selection',
      id: first.id,
      label,
      selectionIds: fullSelectionIds,
      ...(selectionTruncated ? { selectionTruncated: true } : {}),
      attributes: attrs,
    };
  }

  if (section.kind === 'location') {
    const attrs: Record<string, string | number | boolean> = {
      locationId: section.locationId.slice(0, 64),
      canWrite: canWriteHere,
      selectedCount: 0,
    };
    if (locationName) attrs.locationName = locationName;
    if (folderId) attrs.folderId = folderId;
    if (folderPath) attrs.folderPath = folderPath;
    return {
      type: 'files.folder',
      id: folderId ?? section.locationId,
      label: (folderPath || locationName || section.locationId).slice(0, 110),
      attributes: attrs,
    };
  }

  return {
    type: 'files.smart-view',
    id: `view:${section.view}`,
    label: section.label.slice(0, 110),
    attributes: {
      view: section.view,
      selectedCount: 0,
    },
  };
}

export function useFilesContextPublisher(params: {
  authenticated: boolean;
  section: Directory;
  currentLocation: StorageLocation | null;
  breadcrumbs: ReadonlyArray<{ id: string | null; name: string }>;
  canWriteHere: boolean;
  selectedNodes: ReadonlyArray<FileNode>;
  publish: (ctx: WorkspaceContextRef | null) => void;
}): void {
  const { authenticated, section, currentLocation, breadcrumbs, canWriteHere, selectedNodes, publish } = params;
  const lastPublishedRef = useRef<string>('');

  useEffect(() => {
    if (!authenticated) {
      lastPublishedRef.current = '';
      return;
    }
    const ctx = buildFilesWorkspaceContextRef({
      section,
      currentLocation,
      breadcrumbs,
      canWriteHere,
      selectedNodes,
    });
    const serialized = ctx ? JSON.stringify(ctx) : '__null__';
    if (serialized === lastPublishedRef.current) return;
    lastPublishedRef.current = serialized;
    publish(ctx);
  }, [authenticated, breadcrumbs, canWriteHere, currentLocation, publish, section, selectedNodes]);
}
