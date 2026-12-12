import { useEffect, useRef, type FormEvent } from 'react';
import type { FileNode, StorageLocation } from '@swhi/system-contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
} from '@swhi/system-ui';
import { FileSharingDialog } from '../../components/FileSharingDialog';
import { ArchiveDialog } from './ArchiveDialog';
import { BatchRenameDialog } from './BatchRenameDialog';
import { DestinationDialog, type FileDestination } from './DestinationDialog';
import type { ArchiveTaskState, ConflictState, FileClipboard, TransferResult } from './useFileOperations';

export interface FileOperationDialogsProps {
  locations: StorageLocation[];
  suggestedLocationId?: string;
  folderDialogOpen: boolean;
  onFolderDialogOpenChange: (open: boolean) => void;
  newFolderName: string;
  onNewFolderNameChange: (value: string) => void;
  folderBusy: boolean;
  folderError: string;
  onCreateFolderSubmit: (event: FormEvent) => void;
  renameTarget: FileNode | null;
  onCloseRename: () => void;
  renameValue: string;
  onRenameValueChange: (value: string) => void;
  renameBusy: boolean;
  renameError: string;
  onRenameSubmit: (event: FormEvent) => void;
  shareTarget: FileNode | null;
  onCloseShare: () => void;
  localUploadTarget: File[];
  onCloseLocalUpload: () => void;
  onUploadLocalFiles: (files: File[], destination: FileDestination) => Promise<void>;
  batchRename: FileNode[];
  onCloseBatchRename: () => void;
  onBatchRename: (items: { node: FileNode; newName: string }[]) => Promise<void>;
  archiveTask: ArchiveTaskState | null;
  onCloseArchive: () => void;
  onArchiveComplete: (id: string, kind: 'compress' | 'extract') => void;
  moveTarget: FileNode[];
  onCloseMove: () => void;
  onMoveFiles: (items: FileNode[], destination: FileDestination, destinationPath?: string) => Promise<TransferResult>;
  conflicts: ConflictState | null;
  onCloseConflicts: () => void;
  onResolveConflictsKeepBoth: (clipboard: FileClipboard, destination: FileDestination) => void;
  purgeTarget: FileNode[];
  purgeBusy: boolean;
  onClosePurge: () => void;
  onConfirmPurge: (items: FileNode[]) => Promise<void>;
}

export function FileOperationDialogs({
  locations,
  suggestedLocationId,
  folderDialogOpen,
  onFolderDialogOpenChange,
  newFolderName,
  onNewFolderNameChange,
  folderBusy,
  folderError,
  onCreateFolderSubmit,
  renameTarget,
  onCloseRename,
  renameValue,
  onRenameValueChange,
  renameBusy,
  renameError,
  onRenameSubmit,
  shareTarget,
  onCloseShare,
  localUploadTarget,
  onCloseLocalUpload,
  onUploadLocalFiles,
  batchRename,
  onCloseBatchRename,
  onBatchRename,
  archiveTask,
  onCloseArchive,
  onArchiveComplete,
  moveTarget,
  onCloseMove,
  onMoveFiles,
  conflicts,
  onCloseConflicts,
  onResolveConflictsKeepBoth,
  purgeTarget,
  purgeBusy,
  onClosePurge,
  onConfirmPurge,
}: FileOperationDialogsProps) {
  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!renameTarget) return;
    const frame = window.requestAnimationFrame(() => {
      const input = renameInputRef.current;
      if (!input) return;
      input.focus();
      const name = renameTarget.name;
      const lastDot = renameTarget.kind === 'file' ? name.lastIndexOf('.') : -1;
      if (lastDot > 0) input.setSelectionRange(0, lastDot);
      else input.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [renameTarget]);

  return (
    <>
      <Dialog open={folderDialogOpen} onOpenChange={(open) => { if (!folderBusy) onFolderDialogOpenChange(open); }}>
        <DialogContent className="sm:max-w-sm" hideCloseButton={folderBusy}>
          <DialogHeader>
            <DialogTitle>新建文件夹</DialogTitle>
            <DialogDescription>在当前目录创建一个新的托管文件夹。</DialogDescription>
          </DialogHeader>
          <form onSubmit={onCreateFolderSubmit} className="space-y-4">
            <Input
              autoFocus
              type="text"
              value={newFolderName}
              disabled={folderBusy}
              aria-invalid={Boolean(folderError)}
              onChange={(e) => onNewFolderNameChange(e.target.value)}
              placeholder="输入文件夹名称"
            />
            {folderError && <p role="alert" className="text-caption text-danger">{folderError}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={folderBusy} onClick={() => onFolderDialogOpenChange(false)}>
                取消
              </Button>
              <Button type="submit" disabled={folderBusy || !newFolderName.trim()}>
                {folderBusy ? '创建中…' : '创建'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(renameTarget)} onOpenChange={(open) => { if (!open && !renameBusy) onCloseRename(); }}>
        <DialogContent className="sm:max-w-sm" hideCloseButton={renameBusy}>
          <DialogHeader>
            <DialogTitle>重命名「{renameTarget?.name ?? ''}」</DialogTitle>
            <DialogDescription>输入新的文件或文件夹名称。</DialogDescription>
          </DialogHeader>
          <form onSubmit={onRenameSubmit} className="space-y-4">
            <Input
              ref={renameInputRef}
              autoFocus
              type="text"
              value={renameValue}
              disabled={renameBusy}
              aria-invalid={Boolean(renameError)}
              onChange={(e) => onRenameValueChange(e.target.value)}
            />
            {renameError && <p role="alert" className="text-caption text-danger">{renameError}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={renameBusy} onClick={onCloseRename}>
                取消
              </Button>
              <Button type="submit" disabled={renameBusy || !renameValue.trim()}>
                {renameBusy ? '保存中…' : '保存'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {shareTarget && (
        <FileSharingDialog key={shareTarget.id} node={shareTarget} onClose={onCloseShare} />
      )}

      {localUploadTarget.length > 0 && (
        <DestinationDialog
          action="upload"
          locations={locations}
          count={localUploadTarget.length}
          onClose={onCloseLocalUpload}
          onMove={(destination) => onUploadLocalFiles(localUploadTarget, destination)}
        />
      )}

      {batchRename.length > 0 && (
        <BatchRenameDialog items={batchRename} onClose={onCloseBatchRename} onRename={onBatchRename} />
      )}

      {archiveTask && (
        <ArchiveDialog
          action={archiveTask.action}
          destination={archiveTask.destination}
          suggestedName={archiveTask.name}
          onClose={onCloseArchive}
          onComplete={(id) => onArchiveComplete(id, archiveTask.action.kind)}
        />
      )}

      {moveTarget.length > 0 && (
        <DestinationDialog
          locations={locations.filter((location) => moveTarget.every((item) => item.locationId === location.id || item.capabilities.includes('relocate')))}
          suggested={suggestedLocationId}
          count={moveTarget.length}
          movingItems={moveTarget}
          onClose={onCloseMove}
          onMove={(destination, destinationPath) => onMoveFiles(moveTarget, destination, destinationPath)}
        />
      )}

      <Dialog open={Boolean(conflicts)} onOpenChange={(open) => { if (!open) onCloseConflicts(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>目标目录已有同名项目</DialogTitle>
            <DialogDescription>{conflicts?.clipboard.items.map((item) => item.name).join('、')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCloseConflicts}>跳过同名项</Button>
            <Button
              type="button"
              onClick={() => {
                if (!conflicts) return;
                onResolveConflictsKeepBoth(conflicts.clipboard, conflicts.destination);
                onCloseConflicts();
              }}
            >
              保留两者
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={purgeTarget.length > 0} onOpenChange={(open) => { if (!open && !purgeBusy) onClosePurge(); }}>
        <DialogContent hideCloseButton={purgeBusy}>
          <DialogHeader>
            <DialogTitle>彻底删除 {purgeTarget.length} 项？</DialogTitle>
            <DialogDescription>
              彻底删除后无法从回收站恢复。
              {purgeTarget.length > 0 && (
                <>
                  {' '}将删除：
                  {purgeTarget.slice(0, 5).map((item) => item.name).join('、')}
                  {purgeTarget.length > 5 ? ` 等 ${purgeTarget.length} 项` : ''}。
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={purgeBusy} onClick={onClosePurge}>取消</Button>
            <Button
              type="button"
              variant="destructive"
              disabled={purgeBusy}
              onClick={() => {
                void onConfirmPurge(purgeTarget).finally(() => onClosePurge());
              }}
            >
              {purgeBusy ? '正在删除…' : '彻底删除'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
