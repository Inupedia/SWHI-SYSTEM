import type { FileNode } from '@swhi/system-contracts';
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuShortcut,
  cn,
} from '@swhi/system-ui';
import {
  ClipboardPaste,
  CheckSquare,
  Copy,
  Download,
  Eye,
  FileArchive,
  Files,
  FolderInput,
  FolderOpen,
  FolderOutput,
  Info,
  Link2,
  ListChecks,
  MapPin,
  Pencil,
  Pin,
  PinOff,
  RotateCcw,
  Scissors,
  Share2,
  Star,
  Trash2,
  X,
} from '@swhi/system-ui/icons';
import type { FolderShortcut } from '../../api';
import { canDropItemsAt } from '../browser/useFileDrag';
import type { FileDestination } from './DestinationDialog';
import type { FileClipboard } from './useFileOperations';

export interface FileContextMenuProps {
  node: FileNode;
  selection: FileNode[];
  shortcuts: FolderShortcut[];
  clipboard: FileClipboard | null;
  currentDestination: FileDestination | null;
  canWriteHere: boolean;
  multiSelectMode?: boolean;
  onEnterMultiSelect?: (node: FileNode) => void;
  onSelectAll?: () => void;
  onClearSelection?: () => void;
  onQuickLook: (node: FileNode) => void;
  onOpen: (node: FileNode) => void;
  onInspect: (node: FileNode) => void;
  onViewSources?: (node: FileNode) => void;
  onToggleFavorite: (node: FileNode) => void;
  onToggleShortcut: (node: FileNode, enabled: boolean) => void;
  onCopyOrCut: (items: FileNode[], mode: FileClipboard['mode']) => void;
  onMoveDialog: (items: FileNode[]) => void;
  onPasteInto: (destination: FileDestination, destinationPath?: string) => void;
  onDuplicate: (items: FileNode[]) => void;
  onCopyResourceRef: (node: FileNode) => void;
  onShare: (node: FileNode) => void;
  onDownload: (items: FileNode[]) => void;
  onCompress: (items: FileNode[]) => void;
  onExtract: (node: FileNode) => void;
  onRename: (node: FileNode) => void;
  onBatchRename?: (items: FileNode[]) => void;
  onTrash: (items: FileNode[]) => void;
  onRestore: (node: FileNode) => void;
  onRestoreMany?: (items: FileNode[]) => void;
  onPurge: (items: FileNode[]) => void;
}

export function FileContextMenu({
  node,
  selection,
  shortcuts,
  clipboard,
  currentDestination,
  canWriteHere,
  multiSelectMode = false,
  onEnterMultiSelect,
  onSelectAll,
  onClearSelection,
  onQuickLook,
  onOpen,
  onInspect,
  onViewSources,
  onToggleFavorite,
  onToggleShortcut,
  onCopyOrCut,
  onMoveDialog,
  onPasteInto,
  onDuplicate,
  onCopyResourceRef,
  onShare,
  onDownload,
  onCompress,
  onExtract,
  onRename,
  onBatchRename,
  onTrash,
  onRestore,
  onRestoreMany,
  onPurge,
}: FileContextMenuProps) {
  const hasShortcut = shortcuts.some((item) => item.id === node.id);
  const multiSelected = selection.length > 1;
  const inBatchContext = multiSelected || multiSelectMode;
  const copyableSelection = selection.filter((item) => item.capabilities.includes('copy'));
  const movableSelection = selection.filter((item) => item.capabilities.includes('move'));
  const renameableSelection = selection.filter((item) => item.capabilities.includes('rename'));
  const restorableSelection = selection.filter((item) => item.capabilities.includes('restore'));
  const trashableSelection = selection.filter((item) => item.capabilities.includes('trash'));
  const purgeableSelection = selection.filter((item) => item.capabilities.includes('purge'));
  const downloadableSelection = selection.filter(
    (item) =>
      item.capabilities.includes('download') ||
      (item.kind === 'folder' &&
        item.capabilities.includes('open') &&
        item.accessTier !== 'preview_only' &&
        item.accessTier !== 'preview_only_timed')
  );
  const compressibleSelection = selection.filter(
    (item) =>
      item.capabilities.includes('open') &&
      item.accessTier !== 'preview_only' &&
      item.accessTier !== 'preview_only_timed'
  );

  const canPasteIntoFolder = Boolean(
    !inBatchContext &&
      clipboard &&
      node.capabilities.includes('createChild') &&
      (clipboard.mode === 'copy' ||
        canDropItemsAt(
          clipboard.items,
          { locationId: node.locationId, parentId: node.id },
          node.virtualPath
        ))
  );
  const canDuplicateHere = Boolean(
    copyableSelection.length > 0 && currentDestination && canWriteHere
  );
  const canCompressHere = Boolean(
    compressibleSelection.length > 0 && currentDestination && canWriteHere
  );
  const canRename = inBatchContext
    ? (renameableSelection.length > 1 && Boolean(onBatchRename)) || renameableSelection.length === 1
    : node.capabilities.includes('rename');
  const canRestore = inBatchContext
    ? restorableSelection.length > 1
      ? Boolean(onRestoreMany)
      : restorableSelection.length === 1
    : node.capabilities.includes('restore');

  const hasTopGroup = !inBatchContext;
  const hasTransferGroup = Boolean(
    copyableSelection.length > 0 ||
      movableSelection.length > 0 ||
      canPasteIntoFolder ||
      canDuplicateHere ||
      !inBatchContext ||
      downloadableSelection.length > 0 ||
      canCompressHere
  );
  const hasBottomGroup = Boolean(
    canRename ||
      canRestore ||
      trashableSelection.length > 0 ||
      purgeableSelection.length > 0
  );

  return (
    <ContextMenuContent className="w-56">
      {inBatchContext && (
        <>
          <ContextMenuLabel className="text-caption text-muted-foreground">
            已选 {selection.length} 项
          </ContextMenuLabel>
          {onSelectAll && (
            <ContextMenuItem
              data-testid="ctx-select-all"
              onSelect={onSelectAll}
              className="gap-2"
            >
              <CheckSquare className="size-4" />
              全选当前目录
              <ContextMenuShortcut>Ctrl/Cmd+A</ContextMenuShortcut>
            </ContextMenuItem>
          )}
          {onClearSelection && (
            <ContextMenuItem
              data-testid="ctx-clear-selection"
              onSelect={onClearSelection}
              className="gap-2"
            >
              <X className="size-4" />
              {multiSelectMode ? '退出多选' : '取消选择'}
              <ContextMenuShortcut>Esc</ContextMenuShortcut>
            </ContextMenuItem>
          )}
          {(hasTopGroup || hasTransferGroup || hasBottomGroup) && <ContextMenuSeparator />}
        </>
      )}
      {!inBatchContext && (
        <>
          {node.capabilities.includes('preview') && (
            <ContextMenuItem onSelect={() => onQuickLook(node)} className="gap-2">
              <Eye className="size-4" />
              快速预览
              <ContextMenuShortcut>Space</ContextMenuShortcut>
            </ContextMenuItem>
          )}
          {node.capabilities.includes('open') && (
            <ContextMenuItem onSelect={() => onOpen(node)} className="gap-2">
              <FolderOpen className="size-4" />
              {node.kind === 'folder' ? '打开文件夹' : '在查看器中打开'}
              <ContextMenuShortcut>Enter</ContextMenuShortcut>
            </ContextMenuItem>
          )}
          <ContextMenuItem onSelect={() => onInspect(node)} className="gap-2">
            <Info className="size-4" />
            显示简介与版本
          </ContextMenuItem>
          {onEnterMultiSelect && (
            <ContextMenuItem
              data-testid="ctx-enter-multiselect"
              onSelect={() => onEnterMultiSelect(node)}
              className="gap-2"
            >
              <ListChecks className="size-4" />
              多选
            </ContextMenuItem>
          )}
          {onViewSources && node.status === 'active' && (
            <ContextMenuItem
              data-testid="ctx-view-sources"
              onSelect={() => onViewSources(node)}
              className="gap-2"
            >
              <MapPin className="size-4" />
              查看来源与位置…
            </ContextMenuItem>
          )}
          {node.capabilities.includes('favorite') && (
            <ContextMenuItem onSelect={() => onToggleFavorite(node)} className="gap-2">
              <Star className={cn('size-4', node.isFavorite && 'fill-warning text-warning')} />
              {node.isFavorite ? '取消收藏' : '加入收藏'}
            </ContextMenuItem>
          )}
          {node.kind === 'folder' && node.capabilities.includes('open') && (
            <ContextMenuItem onSelect={() => onToggleShortcut(node, !hasShortcut)} className="gap-2">
              {hasShortcut ? <PinOff className="size-4" /> : <Pin className="size-4" />}
              {hasShortcut ? '移除文件夹快捷方式' : '添加文件夹快捷方式'}
            </ContextMenuItem>
          )}
        </>
      )}
      {hasTopGroup && hasTransferGroup && <ContextMenuSeparator />}
      {copyableSelection.length > 0 && (
        <ContextMenuItem onSelect={() => onCopyOrCut(copyableSelection, 'copy')} className="gap-2">
          <Copy className="size-4" />
          复制<ContextMenuShortcut>Ctrl/Cmd+C</ContextMenuShortcut>
        </ContextMenuItem>
      )}
      {movableSelection.length > 0 && (
        <>
          <ContextMenuItem onSelect={() => onCopyOrCut(movableSelection, 'move')} className="gap-2">
            <Scissors className="size-4" />
            剪切<ContextMenuShortcut>Ctrl/Cmd+X</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem
            onSelect={() => onMoveDialog(movableSelection)}
            className="gap-2"
          >
            <FolderInput className="size-4" />
            移动到…
          </ContextMenuItem>
        </>
      )}
      {canPasteIntoFolder && (
        <ContextMenuItem
          onSelect={() => onPasteInto({ locationId: node.locationId, parentId: node.id }, node.virtualPath)}
          className="gap-2"
        >
          <ClipboardPaste className="size-4" />
          粘贴到此目录
        </ContextMenuItem>
      )}
      {canDuplicateHere && (
        <ContextMenuItem onSelect={() => onDuplicate(copyableSelection)} className="gap-2">
          <Files className="size-4" />
          创建副本
        </ContextMenuItem>
      )}
      {!inBatchContext && (
        <ContextMenuItem className="gap-2" onSelect={() => onCopyResourceRef(node)}>
          <Link2 className="size-4" />
          复制资源引用
        </ContextMenuItem>
      )}
      {!inBatchContext && node.capabilities.includes('share') && (
        <ContextMenuItem className="gap-2" onSelect={() => onShare(node)}>
          <Share2 className="size-4" />
          管理共享…
        </ContextMenuItem>
      )}
      {downloadableSelection.length > 0 && (
        <ContextMenuItem className="gap-2" onSelect={() => onDownload(downloadableSelection)}>
          <Download className="size-4" />
          {multiSelected ? `下载所选 ${downloadableSelection.length} 项` : '下载到本地'}
        </ContextMenuItem>
      )}
      {canCompressHere && (
        <>
          <ContextMenuItem onSelect={() => onCompress(compressibleSelection)} className="gap-2">
            <FileArchive className="size-4" />
            压缩为 ZIP…
          </ContextMenuItem>
          {!inBatchContext && node.kind === 'file' && node.extension === 'zip' && (
            <ContextMenuItem onSelect={() => onExtract(node)} className="gap-2">
              <FolderOutput className="size-4" />
              解压 ZIP…
            </ContextMenuItem>
          )}
        </>
      )}
      {hasBottomGroup && (
        <>
          {(hasTopGroup || hasTransferGroup) && <ContextMenuSeparator />}
          {inBatchContext && renameableSelection.length > 1 && onBatchRename ? (
            <ContextMenuItem className="gap-2" onSelect={() => onBatchRename(renameableSelection)}>
              <Pencil className="size-4" />
              批量重命名（{renameableSelection.length} 项）…
            </ContextMenuItem>
          ) : (
            (inBatchContext ? renameableSelection.length === 1 : node.capabilities.includes('rename')) && (
              <ContextMenuItem
                className="gap-2"
                onSelect={() => onRename(inBatchContext ? renameableSelection[0]! : node)}
              >
                <Pencil className="size-4" />
                重命名…
              </ContextMenuItem>
            )
          )}
          {inBatchContext && restorableSelection.length > 1 && onRestoreMany ? (
            <ContextMenuItem className="gap-2" onSelect={() => onRestoreMany(restorableSelection)}>
              <RotateCcw className="size-4" />
              批量恢复（{restorableSelection.length} 项）
            </ContextMenuItem>
          ) : (
            (inBatchContext ? restorableSelection.length === 1 : node.capabilities.includes('restore')) && (
              <ContextMenuItem
                className="gap-2"
                onSelect={() => onRestore(inBatchContext ? restorableSelection[0]! : node)}
              >
                <RotateCcw className="size-4" />
                恢复
              </ContextMenuItem>
            )
          )}
          {trashableSelection.length > 0 && (
            <ContextMenuItem
              data-testid="ctx-trash"
              onSelect={() => onTrash(trashableSelection)}
              className="gap-2 text-danger focus:bg-danger-soft focus:text-danger"
            >
              <Trash2 className="size-4" />
              {multiSelected ? `移至回收站（${trashableSelection.length} 项）` : '移至回收站'}
              <ContextMenuShortcut>Delete</ContextMenuShortcut>
            </ContextMenuItem>
          )}
          {purgeableSelection.length > 0 && (
            <ContextMenuItem
              data-testid="ctx-purge"
              onSelect={() => onPurge(purgeableSelection)}
              className="gap-2 text-danger focus:bg-danger-soft focus:text-danger"
            >
              <Trash2 className="size-4" />
              {multiSelected ? `彻底删除（${purgeableSelection.length} 项）…` : '彻底删除…'}
              <ContextMenuShortcut>Delete</ContextMenuShortcut>
            </ContextMenuItem>
          )}
        </>
      )}
    </ContextMenuContent>
  );
}
