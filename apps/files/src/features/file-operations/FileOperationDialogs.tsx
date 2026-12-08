import type { FormEvent } from 'react';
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
import type { ArchiveTaskState, ConflictState, FileClipboard } from './useFileOperations';

export interface FileOperationDialogsProps {
  locations: StorageLocation[];
  suggestedLocationId?: string;
  folderDialogOpen: boolean;
  onFolderDialogOpenChange: (open: boolean) => void;
  newFolderName: string;
  onNewFolderNameChange: (value: string) => void;
  onCreateFolderSubmit: (event: FormEvent) => void;
  renameTarget: FileNode | null;
  onCloseRename: () => void;
  renameValue: string;
  onRenameValueChange: (value: string) => void;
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
  onMoveFiles: (items: FileNode[], destination: FileDestination) => Promise<void>;
  conflicts: ConflictState | null;
  onCloseConflicts: () => void;
  onResolveConflictsKeepBoth: (clipboard: FileClipboard, destination: FileDestination) => void;
  purgeTarget: FileNode[];
  onClosePurge: () => void;
  onConfirmPurge: (items: FileNode[]) => void;
}

export function FileOperationDialogs({
  locations,
  suggestedLocationId,
  folderDialogOpen,
  onFolderDialogOpenChange,
  newFolderName,
  onNewFolderNameChange,
  onCreateFolderSubmit,
  renameTarget,
  onCloseRename,
  renameValue,
  onRenameValueChange,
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
  onClosePurge,
  onConfirmPurge,
}: FileOperationDialogsProps) {
  return (
    <>
      <Dialog open={folderDialogOpen} onOpenChange={onFolderDialogOpenChange}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>新建文件夹</DialogTitle>
            <DialogDescription>在当前目录创建一个新的托管文件夹。</DialogDescription>
          </DialogHeader>
          <form onSubmit={onCreateFolderSubmit} className="space-y-4">
            <Input
              autoFocus
              type="text"
              value={newFolderName}
              onChange={(e) => onNewFolderNameChange(e.target.value)}
              placeholder="输入文件夹名称"
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onFolderDialogOpenChange(false)}>
                取消
              </Button>
              <Button type="submit">创建</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(renameTarget)} onOpenChange={(open) => !open && onCloseRename()}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>重命名「{renameTarget?.name ?? ''}」</DialogTitle>
          </DialogHeader>
          <form onSubmit={onRenameSubmit} className="space-y-4">
            <Input
              autoFocus
              type="text"
              value={renameValue}
              onChange={(e) => onRenameValueChange(e.target.value)}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onCloseRename}>
                取消
              </Button>
              <Button type="submit">保存</Button>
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
          onClose={onCloseMove}
          onMove={(destination) => onMoveFiles(moveTarget, destination)}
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

      <Dialog open={purgeTarget.length > 0} onOpenChange={(open) => { if (!open) onClosePurge(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>彻底删除 {purgeTarget.length} 项？</DialogTitle>
            <DialogDescription>彻底删除后无法从回收站恢复。</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClosePurge}>取消</Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                onConfirmPurge(purgeTarget);
                onClosePurge();
              }}
            >
              彻底删除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
