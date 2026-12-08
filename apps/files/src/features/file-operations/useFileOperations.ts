import { useCallback, useState, type FormEvent } from 'react';
import type { FileNode } from '@swhi/system-contracts';
import {
  copyNode,
  createFolder,
  deleteNode,
  FileApiError,
  patchNode,
  relocateNode,
  restoreNode,
  syncExternalLocation,
  type ArchiveAction,
  type DownloadTarget,
} from '../../api';
import type { Directory } from '../navigator/useFilesNavigation';
import type { FileDestination } from './DestinationDialog';

export interface FileClipboard {
  mode: 'copy' | 'move';
  items: FileNode[];
}

export interface ConflictState {
  clipboard: FileClipboard;
  destination: FileDestination;
}

export interface ArchiveTaskState {
  action: ArchiveAction;
  destination: FileDestination;
  name: string;
}

export interface UseFileOperationsOptions {
  section: Directory;
  parentId: string | null;
  canWriteHere: boolean;
  currentDestination: FileDestination | null;
  enqueueDownload: (target: DownloadTarget, label: string) => void;
  setSelectedId: (id: string | null) => void;
  removeFromSelection: (ids: ReadonlySet<string>) => void;
  refreshNodes: () => Promise<void>;
  refreshLocations: () => Promise<void>;
  notify: (message: string) => void;
}

export function useFileOperations({
  section,
  parentId,
  canWriteHere,
  currentDestination,
  enqueueDownload,
  setSelectedId,
  removeFromSelection,
  refreshNodes,
  refreshLocations,
  notify,
}: UseFileOperationsOptions) {
  const [clipboard, setClipboard] = useState<FileClipboard | null>(null);
  const [moveTarget, setMoveTarget] = useState<FileNode[]>([]);
  const [batchRename, setBatchRename] = useState<FileNode[]>([]);
  const [archiveTask, setArchiveTask] = useState<ArchiveTaskState | null>(null);
  const [conflicts, setConflicts] = useState<ConflictState | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<FileNode[]>([]);
  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renameTarget, setRenameTarget] = useState<FileNode | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [shareTarget, setShareTarget] = useState<FileNode | null>(null);
  const [localUploadTarget, setLocalUploadTarget] = useState<File[]>([]);
  const [syncingNas, setSyncingNas] = useState(false);

  const rememberFiles = useCallback((items: FileNode[], mode: FileClipboard['mode']) => {
    const transferable = items.filter((node) => node.capabilities.includes(mode));
    if (!transferable.length) return;
    setClipboard({ mode, items: transferable });
    notify(mode === 'copy' ? `已复制 ${transferable.length} 项` : `已剪切 ${transferable.length} 项`);
  }, [notify]);

  const transferFiles = useCallback(async (
    source: FileClipboard,
    destination: FileDestination,
    policy: 'fail' | 'keepBoth' = 'fail'
  ) => {
    const duplicate: FileNode[] = [];
    const failed: string[] = [];
    const moved = new Set<string>();
    let completed = 0;
    for (const node of source.items) {
      try {
        if (source.mode === 'copy') {
          await copyNode(node.id, destination, policy);
        } else if (node.locationId === destination.locationId) {
          await patchNode(node.id, { parentId: destination.parentId, conflict: policy });
          moved.add(node.id);
        } else if (node.capabilities.includes('relocate')) {
          await relocateNode(node.id, destination, policy);
          moved.add(node.id);
        } else {
          failed.push(`${node.name}（缺少跨空间移动权限）`);
          continue;
        }
        completed += 1;
      } catch (err) {
        if (err instanceof FileApiError && err.code === 'DUPLICATE_NAME' && policy === 'fail') {
          duplicate.push(node);
        } else {
          failed.push(node.name);
        }
      }
    }
    if (moved.size) {
      removeFromSelection(moved);
      setClipboard((previous) => {
        if (previous?.mode !== 'move') return previous;
        const items = previous.items.filter((item) => !moved.has(item.id));
        return items.length ? { ...previous, items } : null;
      });
    }
    if (duplicate.length) setConflicts({ clipboard: { ...source, items: duplicate }, destination });
    if (completed || failed.length) {
      notify(`已${source.mode === 'move' ? '移动' : '复制'} ${completed} 项${failed.length ? `，失败 ${failed.length} 项：${failed[0]}` : ''}`);
    }
    if (completed) await Promise.all([refreshNodes(), refreshLocations()]);
  }, [notify, refreshLocations, refreshNodes, removeFromSelection]);

  const downloadFiles = useCallback((items: FileNode[]) => {
    const eligible = items.filter((node) => node.capabilities.includes('download') || (node.kind === 'folder' && node.capabilities.includes('open')));
    if (!eligible.length) return;
    if (eligible.length > 100) {
      notify('每个下载归档可选择最多 100 个文件或文件夹。');
      return;
    }
    const [file] = eligible;
    if (eligible.length === 1 && file?.kind === 'file') {
      enqueueDownload({ kind: 'file', id: file.id }, file.name);
    } else {
      enqueueDownload({ kind: 'archive', ids: eligible.map((node) => node.id) }, 'SWHI-Files.zip');
    }
    notify('已加入下载队列');
  }, [enqueueDownload, notify]);

  const compressFiles = useCallback((items: FileNode[]) => {
    if (!canWriteHere || !currentDestination || !items.length) return;
    if (items.length > 100) {
      notify('每个 ZIP 最多可以选择 100 个文件或文件夹。');
      return;
    }
    const name = items.length === 1 ? items[0]!.name.slice(0, 196) + '.zip' : '文件归档.zip';
    setArchiveTask({ action: { kind: 'compress', ids: items.map((item) => item.id) }, destination: currentDestination, name });
  }, [canWriteHere, currentDestination, notify]);

  const extractFile = useCallback((node: FileNode) => {
    if (!canWriteHere || !currentDestination) return;
    setArchiveTask({
      action: { kind: 'extract', id: node.id },
      destination: currentDestination,
      name: node.name.replace(/\.zip$/i, '').trim() || '解压文件',
    });
  }, [canWriteHere, currentDestination]);

  const removeFiles = useCallback(async (items: FileNode[], permanent: boolean) => {
    const action = permanent ? 'purge' : 'trash';
    const eligible = items.filter((node) => node.capabilities.includes(action));
    let removed = 0;
    for (const node of eligible) {
      try {
        await deleteNode(node.id, permanent);
        removed += 1;
      } catch (err) {
        notify(`${node.name}：${err instanceof Error ? err.message : '删除失败'}`);
      }
    }
    if (removed) {
      notify(`${permanent ? '已彻底删除' : '已移至回收站'} ${removed} 项`);
      setSelectedId(null);
      await Promise.all([refreshNodes(), refreshLocations()]);
    }
  }, [notify, refreshLocations, refreshNodes, setSelectedId]);

  const handleCreateFolderSubmit = useCallback(async (e: FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim() || section.kind !== 'location') return;
    try {
      await createFolder({
        locationId: section.locationId,
        parentId,
        name: newFolderName.trim(),
      });
      setFolderDialogOpen(false);
      setNewFolderName('');
      notify('文件夹已创建');
      await Promise.all([refreshNodes(), refreshLocations()]);
    } catch (err) {
      notify(err instanceof Error ? err.message : '新建文件夹失败');
    }
  }, [newFolderName, notify, parentId, refreshLocations, refreshNodes, section]);

  const handleRenameSubmit = useCallback(async (e: FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    try {
      await patchNode(renameTarget.id, { name: renameValue.trim() });
      setRenameTarget(null);
      setRenameValue('');
      notify('重命名成功');
      await refreshNodes();
    } catch (err) {
      notify(err instanceof Error ? err.message : '重命名失败');
    }
  }, [notify, refreshNodes, renameTarget, renameValue]);

  const handleToggleFavorite = useCallback(async (node: FileNode) => {
    try {
      await patchNode(node.id, { isFavorite: !node.isFavorite });
      notify(node.isFavorite ? '已取消收藏' : '已加入收藏');
      await refreshNodes();
    } catch (err) {
      notify(err instanceof Error ? err.message : '操作失败');
    }
  }, [notify, refreshNodes]);

  const handleRestore = useCallback(async (node: FileNode) => {
    try {
      await restoreNode(node.id);
      notify(`已恢复「${node.name}」`);
      await Promise.all([refreshNodes(), refreshLocations()]);
    } catch (err) {
      notify(err instanceof Error ? err.message : '恢复失败');
    }
  }, [notify, refreshLocations, refreshNodes]);

  const handleSyncNas = useCallback(async (locationId: string) => {
    setSyncingNas(true);
    try {
      await syncExternalLocation(locationId);
      notify('已加入挂载扫描队列');
      await refreshLocations();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'NAS 同步失败');
    } finally {
      setSyncingNas(false);
    }
  }, [notify, refreshLocations]);

  const handleBatchRename = useCallback(async (items: { node: FileNode; newName: string }[]) => {
    let renamed = 0;
    for (const { node, newName } of items) {
      try {
        await patchNode(node.id, { name: newName });
        renamed += 1;
      } catch (error) {
        notify(`${node.name}：${error instanceof Error ? error.message : '重命名失败'}`);
      }
    }
    if (renamed) notify(`已重命名 ${renamed} 项`);
    await refreshNodes();
  }, [notify, refreshNodes]);

  const startRename = useCallback((node: FileNode) => {
    setRenameTarget(node);
    setRenameValue(node.name);
  }, []);

  const hasOpenOperationDialog = Boolean(
    folderDialogOpen || renameTarget || shareTarget || moveTarget.length ||
    batchRename.length || archiveTask || conflicts || purgeTarget.length || localUploadTarget.length
  );

  return {
    clipboard,
    moveTarget,
    setMoveTarget,
    batchRename,
    setBatchRename,
    archiveTask,
    setArchiveTask,
    conflicts,
    setConflicts,
    purgeTarget,
    setPurgeTarget,
    folderDialogOpen,
    setFolderDialogOpen,
    newFolderName,
    setNewFolderName,
    renameTarget,
    setRenameTarget,
    renameValue,
    setRenameValue,
    shareTarget,
    setShareTarget,
    localUploadTarget,
    setLocalUploadTarget,
    syncingNas,
    hasOpenOperationDialog,
    rememberFiles,
    transferFiles,
    downloadFiles,
    compressFiles,
    extractFile,
    removeFiles,
    handleCreateFolderSubmit,
    handleRenameSubmit,
    handleToggleFavorite,
    handleRestore,
    handleSyncNas,
    handleBatchRename,
    startRename,
  };
}
