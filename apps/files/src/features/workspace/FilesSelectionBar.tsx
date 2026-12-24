import React from 'react';
import type { FileNode } from '@swhi/system-contracts';
import { Button } from '@swhi/system-ui';
import {
  Download,
  FolderInput,
  Pencil,
  RotateCcw,
  Share2,
  Trash2,
  X,
} from '@swhi/system-ui/icons';

export interface FilesSelectionBarProps {
  selectedNodes: FileNode[];
  onClearSelection: () => void;
  onDownload: (items: FileNode[]) => void;
  onShare: (node: FileNode) => void;
  onMove: (items: FileNode[]) => void;
  onRename: (node: FileNode) => void;
  onBatchRename: (items: FileNode[]) => void;
  onTrash: (items: FileNode[]) => void;
  onRestore: (node: FileNode) => void;
  onRestoreMany: (items: FileNode[]) => void;
  onPurge: (items: FileNode[]) => void;
}

export const FilesSelectionBar: React.FC<FilesSelectionBarProps> = ({
  selectedNodes,
  onClearSelection,
  onDownload,
  onShare,
  onMove,
  onRename,
  onBatchRename,
  onTrash,
  onRestore,
  onRestoreMany,
  onPurge,
}) => {
  if (selectedNodes.length === 0) return null;

  const downloadable = selectedNodes.filter(
    (item) =>
      item.capabilities.includes('download') ||
      (item.kind === 'folder' &&
        item.capabilities.includes('open') &&
        item.accessTier !== 'preview_only' &&
        item.accessTier !== 'preview_only_timed')
  );
  const movable = selectedNodes.filter((item) => item.capabilities.includes('move'));
  const renameable = selectedNodes.filter((item) => item.capabilities.includes('rename'));
  const trashable = selectedNodes.filter((item) => item.capabilities.includes('trash'));
  const restorable = selectedNodes.filter((item) => item.capabilities.includes('restore'));
  const purgeable = selectedNodes.filter((item) => item.capabilities.includes('purge'));
  const singleNode = selectedNodes.length === 1 ? selectedNodes[0]! : null;
  const inTrashSelection = restorable.length > 0 || purgeable.length > 0;

  return (
    <div
      role="region"
      aria-label="已选文件批量操作"
      data-testid="files-selection-bar"
      className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/80 bg-accent/35 px-3.5 py-2"
    >
      <div className="flex items-center gap-2">
        <span
          data-testid="files-selection-count"
          className="tabular text-control font-medium text-foreground"
        >
          已选 {selectedNodes.length} 项
        </span>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          data-testid="btn-clear-selection"
          onClick={onClearSelection}
        >
          <X className="size-3.5" />
          取消选择
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {inTrashSelection ? (
          <>
            {restorable.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                data-testid="bulk-btn-restore"
                onClick={() =>
                  restorable.length === 1 ? onRestore(restorable[0]!) : onRestoreMany(restorable)
                }
              >
                <RotateCcw className="size-3.5" />
                {restorable.length > 1 ? `还原 (${restorable.length})` : '还原'}
              </Button>
            )}
            {purgeable.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                data-testid="bulk-btn-purge"
                className="border-danger/40 text-danger hover:bg-danger-soft hover:text-danger"
                onClick={() => onPurge(purgeable)}
              >
                <Trash2 className="size-3.5" />
                {purgeable.length > 1 ? `彻底删除 (${purgeable.length})…` : '彻底删除…'}
              </Button>
            )}
          </>
        ) : (
          <>
            {downloadable.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                data-testid="bulk-btn-download"
                onClick={() => onDownload(downloadable)}
              >
                <Download className="size-3.5" />
                {selectedNodes.length > 1 ? `下载 (${downloadable.length})` : '下载'}
              </Button>
            )}
            {singleNode && singleNode.capabilities.includes('share') && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                data-testid="bulk-btn-share"
                onClick={() => onShare(singleNode)}
              >
                <Share2 className="size-3.5" />
                共享…
              </Button>
            )}
            {movable.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                data-testid="bulk-btn-move"
                onClick={() => onMove(movable)}
              >
                <FolderInput className="size-3.5" />
                移动到…
              </Button>
            )}
            {singleNode && renameable.length === 1 ? (
              <Button
                type="button"
                variant="outline"
                size="xs"
                data-testid="bulk-btn-rename"
                onClick={() => onRename(singleNode)}
              >
                <Pencil className="size-3.5" />
                重命名
              </Button>
            ) : (
              renameable.length > 1 && (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  data-testid="bulk-btn-rename"
                  onClick={() => onBatchRename(renameable)}
                >
                  <Pencil className="size-3.5" />
                  批量重命名 ({renameable.length})
                </Button>
              )
            )}
            {trashable.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                data-testid="bulk-btn-trash"
                className="border-danger/40 text-danger hover:bg-danger-soft hover:text-danger"
                onClick={() => onTrash(trashable)}
              >
                <Trash2 className="size-3.5" />
                {selectedNodes.length > 1 ? `移至回收站 (${trashable.length})` : '移至回收站'}
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
};
