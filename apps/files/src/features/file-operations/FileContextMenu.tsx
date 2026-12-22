import type { FileNode } from '@swhi/system-contracts';
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  cn,
} from '@swhi/system-ui';
import {
  Copy,
  Download,
  Eye,
  FolderOpen,
  Info,
  Pencil,
  RotateCcw,
  Share2,
  Star,
  Trash2,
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
  onQuickLook: (node: FileNode) => void;
  onOpen: (node: FileNode) => void;
  onInspect: (node: FileNode) => void;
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
  onTrash: (items: FileNode[]) => void;
  onRestore: (node: FileNode) => void;
  onPurge: (items: FileNode[]) => void;
}

export function FileContextMenu({
  node,
  selection,
  shortcuts,
  clipboard,
  currentDestination,
  canWriteHere,
  onQuickLook,
  onOpen,
  onInspect,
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
  onTrash,
  onRestore,
  onPurge,
}: FileContextMenuProps) {
  const hasShortcut = shortcuts.some((item) => item.id === node.id);

  return (
    <ContextMenuContent className="w-56">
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
      {node.capabilities.includes('favorite') && (
        <ContextMenuItem onSelect={() => onToggleFavorite(node)} className="gap-2">
          <Star className={cn('size-4', node.isFavorite && 'fill-warning text-warning')} />
          {node.isFavorite ? '取消收藏' : '加入收藏'}
        </ContextMenuItem>
      )}
      {node.kind === 'folder' && node.capabilities.includes('open') && (
        <ContextMenuItem onSelect={() => onToggleShortcut(node, !hasShortcut)}>
          {hasShortcut ? '移除文件夹快捷方式' : '添加文件夹快捷方式'}
        </ContextMenuItem>
      )}
      <ContextMenuSeparator />
      {node.capabilities.includes('copy') && (
        <ContextMenuItem onSelect={() => onCopyOrCut(selection, 'copy')}>
          复制<ContextMenuShortcut>Ctrl/Cmd+C</ContextMenuShortcut>
        </ContextMenuItem>
      )}
      {node.capabilities.includes('move') && (
        <>
          <ContextMenuItem onSelect={() => onCopyOrCut(selection, 'move')}>
            剪切<ContextMenuShortcut>Ctrl/Cmd+X</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => onMoveDialog(selection.filter((item) => item.capabilities.includes('move')))}>
            移动到…
          </ContextMenuItem>
        </>
      )}
      {clipboard &&
        node.capabilities.includes('createChild') &&
        (clipboard.mode === 'copy' ||
          canDropItemsAt(clipboard.items, { locationId: node.locationId, parentId: node.id }, node.virtualPath)) && (
        <ContextMenuItem onSelect={() => onPasteInto({ locationId: node.locationId, parentId: node.id }, node.virtualPath)}>
          粘贴到此目录
        </ContextMenuItem>
      )}
      {node.capabilities.includes('copy') && currentDestination && canWriteHere && (
        <ContextMenuItem onSelect={() => onDuplicate(selection)}>
          创建副本
        </ContextMenuItem>
      )}
      <ContextMenuItem className="gap-2" onSelect={() => onCopyResourceRef(node)}>
        <Copy className="size-4" />
        复制资源引用
      </ContextMenuItem>
      {node.capabilities.includes('share') && (
        <ContextMenuItem className="gap-2" onSelect={() => onShare(node)}>
          <Share2 className="size-4" />
          管理共享…
        </ContextMenuItem>
      )}
      {(node.capabilities.includes('download') ||
        (node.kind === 'folder' &&
          node.capabilities.includes('open') &&
          node.accessTier !== 'preview_only' &&
          node.accessTier !== 'preview_only_timed')) && (
        <ContextMenuItem className="gap-2" onSelect={() => onDownload(selection)}>
          <Download className="size-4" />
          下载到本地
        </ContextMenuItem>
      )}
      {node.capabilities.includes('open') &&
        node.accessTier !== 'preview_only' &&
        node.accessTier !== 'preview_only_timed' &&
        currentDestination &&
        canWriteHere && (
        <>
          <ContextMenuItem onSelect={() => onCompress(selection)}>压缩为 ZIP…</ContextMenuItem>
          {node.kind === 'file' && node.extension === 'zip' && (
            <ContextMenuItem onSelect={() => onExtract(node)}>解压 ZIP…</ContextMenuItem>
          )}
        </>
      )}
      {(node.capabilities.includes('rename') || node.capabilities.includes('trash') || node.capabilities.includes('restore') || node.capabilities.includes('purge')) && (
        <>
          <ContextMenuSeparator />
          {node.capabilities.includes('rename') && (
            <ContextMenuItem className="gap-2" onSelect={() => onRename(node)}>
              <Pencil className="size-4" />
              重命名…
            </ContextMenuItem>
          )}
          {node.capabilities.includes('restore') && (
            <ContextMenuItem className="gap-2" onSelect={() => onRestore(node)}>
              <RotateCcw className="size-4" />
              恢复
            </ContextMenuItem>
          )}
          {node.capabilities.includes('trash') && (
            <ContextMenuItem
              onSelect={() => onTrash(selection)}
              className="gap-2 text-danger focus:bg-danger-soft focus:text-danger"
            >
              <Trash2 className="size-4" />
              移至回收站
            </ContextMenuItem>
          )}
          {node.capabilities.includes('purge') && (
            <ContextMenuItem
              onSelect={() => onPurge(selection.filter((item) => item.capabilities.includes('purge')))}
              className="gap-2 text-danger focus:bg-danger-soft focus:text-danger"
            >
              <Trash2 className="size-4" />
              彻底删除…
            </ContextMenuItem>
          )}
        </>
      )}
    </ContextMenuContent>
  );
}
