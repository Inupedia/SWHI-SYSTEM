import { useCallback, useState, type FormEvent } from 'react';
import { serializeFilesForClipboard, type FileNode } from '@swhi/system-contracts';
import { notify as notifyToast } from '@swhi/system-ui';
import { writeTextToSystemClipboard } from './fileClipboard';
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

export function validateFileName(raw: string): string | null {
  const name = raw.trim();
  if (!name) return '请输入名称';
  if (name.length > 200) return '名称不能超过 200 个字符';
  if (name === '.' || name === '..' || /[/\\]/.test(name)) return '名称不能包含路径分隔符或为“.”/“..”';
  return null;
}

export interface TransferResult {
  completed: number;
  failed: string[];
  duplicateCount: number;
}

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
  const [folderDialogOpen, setFolderDialogOpenState] = useState(false);
  const [newFolderName, setNewFolderNameState] = useState('');
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderError, setFolderError] = useState('');
  const [renameTarget, setRenameTargetState] = useState<FileNode | null>(null);
  const [renameValue, setRenameValueState] = useState('');
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState('');
  const [purgeBusy, setPurgeBusy] = useState(false);
  const [shareTarget, setShareTarget] = useState<FileNode | null>(null);
  const [localUploadTarget, setLocalUploadTarget] = useState<File[]>([]);
  const [syncingNas, setSyncingNas] = useState(false);

  const setFolderDialogOpen = useCallback((open: boolean) => {
    setFolderDialogOpenState(open);
    if (!open) {
      setNewFolderNameState('');
      setFolderError('');
    }
  }, []);

  const setNewFolderName = useCallback((value: string) => {
    setNewFolderNameState(value);
    setFolderError('');
  }, []);

  const setRenameTarget = useCallback((target: FileNode | null) => {
    setRenameTargetState(target);
    if (!target) {
      setRenameValueState('');
      setRenameError('');
    }
  }, []);

  const setRenameValue = useCallback((value: string) => {
    setRenameValueState(value);
    setRenameError('');
  }, []);

  const rememberFiles = useCallback((items: FileNode[], mode: FileClipboard['mode']) => {
    const transferable = items.filter((node) => node.capabilities.includes(mode));
    if (!transferable.length) return;
    setClipboard({ mode, items: transferable });
    if (mode === 'copy') {
      const payload = serializeFilesForClipboard(transferable);
      if (payload) void writeTextToSystemClipboard(payload);
    }
    notify(
      mode === 'copy'
        ? `已复制 ${transferable.length} 项（可粘贴到目录或即时通讯）`
        : `已剪切 ${transferable.length} 项`
    );
  }, [notify]);

  const transferFiles = useCallback(async (
    source: FileClipboard,
    destination: FileDestination,
    policy: 'fail' | 'keepBoth' = 'fail',
    destinationPath?: string
  ): Promise<TransferResult> => {
    const duplicate: FileNode[] = [];
    const failed: string[] = [];
    const moved = new Set<string>();
    let completed = 0;
    for (const node of source.items) {
      if (source.mode === 'move') {
        if (node.id === destination.parentId) {
          failed.push(`${node.name}（不能移动到自身目录）`);
          continue;
        }
        if (
          node.locationId === destination.locationId &&
          destinationPath &&
          node.kind === 'folder' &&
          destinationPath.startsWith(`${node.virtualPath}/`)
        ) {
          failed.push(`${node.name}（不能移动到子目录）`);
          continue;
        }
        if (node.locationId === destination.locationId && node.parentId === destination.parentId) {
          failed.push(`${node.name}（已在目标目录中）`);
          continue;
        }
      }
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
          const reason = err instanceof Error && err.message ? `（${err.message}）` : '';
          failed.push(`${node.name}${reason}`);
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
      const actionText = source.mode === 'move' ? '移动' : '复制';
      if (completed && failed.length) {
        notify(`已${actionText} ${completed} 项，失败 ${failed.length} 项：${failed[0]}`);
      } else if (completed) {
        notify(`已${actionText} ${completed} 项`);
      } else {
        notify(`${actionText}失败：${failed[0]}${failed.length > 1 ? ` 等 ${failed.length} 项` : ''}`);
      }
    }
    if (completed) await Promise.all([refreshNodes(), refreshLocations()]);
    return { completed, failed, duplicateCount: duplicate.length };
  }, [notify, refreshLocations, refreshNodes, removeFromSelection]);

  const downloadFiles = useCallback((items: FileNode[]) => {
    const eligible = items.filter(
      (node) =>
        node.capabilities.includes('download') ||
        (node.kind === 'folder' &&
          node.capabilities.includes('open') &&
          node.accessTier !== 'preview_only' &&
          node.accessTier !== 'preview_only_timed')
    );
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
    if (!eligible.length) return;
    if (permanent) setPurgeBusy(true);
    const removedIds = new Set<string>();
    const failed: string[] = [];
    try {
      for (const node of eligible) {
        try {
          await deleteNode(node.id, permanent);
          removedIds.add(node.id);
        } catch (err) {
          failed.push(`${node.name}：${err instanceof Error ? err.message : '删除失败'}`);
        }
      }
      if (removedIds.size) {
        removeFromSelection(removedIds);
        if (failed.length) {
          notify(`${permanent ? '已彻底删除' : '已移至回收站'} ${removedIds.size} 项，失败 ${failed.length} 项（${failed[0]}）`);
        } else if (!permanent) {
          const ids = Array.from(removedIds);
          notifyToast.info(`已移至回收站 ${removedIds.size} 项`, {
            duration: 5000,
            action: {
              label: '撤销',
              onClick: () => {
                void Promise.all(ids.map((id) => restoreNode(id)))
                  .then(() => Promise.all([refreshNodes(), refreshLocations()]))
                  .then(() => notify(`已撤销移入回收站（${ids.length} 项）`))
                  .catch(() => notify('撤销失败，请在回收站手动还原'));
              },
            },
          });
        } else {
          notify(`已彻底删除 ${removedIds.size} 项`);
        }
        await Promise.all([refreshNodes(), refreshLocations()]);
      } else if (failed.length) {
        notify(`${failed[0]}${failed.length > 1 ? ` 等 ${failed.length} 项失败` : ''}`);
      }
    } finally {
      if (permanent) setPurgeBusy(false);
    }
  }, [notify, refreshLocations, refreshNodes, removeFromSelection]);

  const handleCreateFolderSubmit = useCallback(async (e: FormEvent) => {
    e.preventDefault();
    if (folderBusy || section.kind !== 'location') return;
    const validationError = validateFileName(newFolderName);
    if (validationError) {
      setFolderError(validationError);
      return;
    }
    setFolderBusy(true);
    setFolderError('');
    try {
      await createFolder({
        locationId: section.locationId,
        parentId,
        name: newFolderName.trim(),
      });
      setFolderDialogOpen(false);
      notify('文件夹已创建');
      await Promise.all([refreshNodes(), refreshLocations()]);
    } catch (err) {
      setFolderError(err instanceof Error ? err.message : '新建文件夹失败');
    } finally {
      setFolderBusy(false);
    }
  }, [folderBusy, newFolderName, notify, parentId, refreshLocations, refreshNodes, section, setFolderDialogOpen]);

  const handleRenameSubmit = useCallback(async (e: FormEvent) => {
    e.preventDefault();
    if (renameBusy || !renameTarget) return;
    const validationError = validateFileName(renameValue);
    if (validationError) {
      setRenameError(validationError);
      return;
    }
    const trimmed = renameValue.trim();
    if (trimmed === renameTarget.name) {
      setRenameTarget(null);
      return;
    }
    setRenameBusy(true);
    setRenameError('');
    try {
      await patchNode(renameTarget.id, { name: trimmed });
      setRenameTarget(null);
      notify('重命名成功');
      await refreshNodes();
    } catch (err) {
      setRenameError(err instanceof Error ? err.message : '重命名失败');
    } finally {
      setRenameBusy(false);
    }
  }, [notify, refreshNodes, renameBusy, renameTarget, renameValue, setRenameTarget]);

  const handleToggleFavorite = useCallback(async (node: FileNode) => {
    try {
      await patchNode(node.id, { isFavorite: !node.isFavorite });
      if (node.isFavorite && section.kind === 'smart' && section.view === 'favorites') {
        removeFromSelection(new Set([node.id]));
      }
      notify(node.isFavorite ? '已取消收藏' : '已加入收藏');
      await refreshNodes();
    } catch (err) {
      notify(err instanceof Error ? err.message : '操作失败');
    }
  }, [notify, refreshNodes, removeFromSelection, section]);

  const handleRestore = useCallback(async (node: FileNode) => {
    try {
      await restoreNode(node.id);
      removeFromSelection(new Set([node.id]));
      notify(`已恢复「${node.name}」`);
      await Promise.all([refreshNodes(), refreshLocations()]);
    } catch (err) {
      notify(err instanceof Error ? err.message : '恢复失败');
    }
  }, [notify, refreshLocations, refreshNodes, removeFromSelection]);

  const handleRestoreMany = useCallback(async (items: FileNode[]) => {
    const eligible = items.filter((node) => node.capabilities.includes('restore'));
    if (!eligible.length) return;
    const restoredIds = new Set<string>();
    const failed: string[] = [];
    for (const node of eligible) {
      try {
        await restoreNode(node.id);
        restoredIds.add(node.id);
      } catch (err) {
        failed.push(`${node.name}：${err instanceof Error ? err.message : '恢复失败'}`);
      }
    }
    if (restoredIds.size) {
      removeFromSelection(restoredIds);
      notify(
        failed.length
          ? `已恢复 ${restoredIds.size} 项，失败 ${failed.length} 项（${failed[0]}）`
          : `已恢复 ${restoredIds.size} 项`
      );
      await Promise.all([refreshNodes(), refreshLocations()]);
    } else if (failed.length) {
      notify(`${failed[0]}${failed.length > 1 ? ` 等 ${failed.length} 项失败` : ''}`);
    }
  }, [notify, refreshLocations, refreshNodes, removeFromSelection]);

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
    const failed: string[] = [];
    for (const { node, newName } of items) {
      try {
        await patchNode(node.id, { name: newName });
        renamed += 1;
      } catch (error) {
        failed.push(`${node.name}：${error instanceof Error ? error.message : '重命名失败'}`);
      }
    }
    if (renamed && failed.length) {
      notify(`已重命名 ${renamed} 项，失败 ${failed.length} 项（${failed[0]}）`);
    } else if (renamed) {
      notify(`已重命名 ${renamed} 项`);
    } else if (failed.length) {
      notify(`${failed[0]}${failed.length > 1 ? ` 等 ${failed.length} 项失败` : ''}`);
    }
    await refreshNodes();
  }, [notify, refreshNodes]);

  const startRename = useCallback((node: FileNode) => {
    setRenameError('');
    setRenameTargetState(node);
    setRenameValueState(node.name);
  }, []);

  // Keep unused setSelectedId referenced cleanly if caller relies on external clear
  void setSelectedId;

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
    purgeBusy,
    folderDialogOpen,
    setFolderDialogOpen,
    newFolderName,
    setNewFolderName,
    folderBusy,
    folderError,
    renameTarget,
    setRenameTarget,
    renameValue,
    setRenameValue,
    renameBusy,
    renameError,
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
    handleRestoreMany,
    handleSyncNas,
    handleBatchRename,
    startRename,
  };
}
