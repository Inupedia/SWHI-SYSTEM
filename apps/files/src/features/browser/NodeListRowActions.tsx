import type { FileNode } from '@swhi/system-contracts';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  cn,
} from '@swhi/system-ui';
import {
  Download,
  Eye,
  FolderInput,
  Info,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Share2,
  Star,
  Trash2,
  TrashAnimatedIcon,
} from '@swhi/system-ui/icons';

export interface NodeListRowActionsProps {
  node: FileNode;
  inPickerMode: boolean;
  actionTabIndex: number;
  onPreview: (node: FileNode) => void;
  onFavorite: (node: FileNode) => void;
  onPurge: (node: FileNode) => void;
  onRestore: (node: FileNode) => void;
  onTrash?: (node: FileNode) => void;
  onInspect?: (node: FileNode) => void;
  onDownload?: (node: FileNode) => void;
  onShare?: (node: FileNode) => void;
  onRename?: (node: FileNode) => void;
  onMove?: (node: FileNode) => void;
}

export function NodeListRowActions({
  node,
  inPickerMode,
  actionTabIndex,
  onPreview,
  onFavorite,
  onPurge,
  onRestore,
  onTrash,
  onInspect,
  onDownload,
  onShare,
  onRename,
  onMove,
}: NodeListRowActionsProps) {
  const canDownload =
    node.capabilities.includes('download') ||
    (node.kind === 'folder' &&
      node.capabilities.includes('open') &&
      node.accessTier !== 'preview_only' &&
      node.accessTier !== 'preview_only_timed');
  const hasMoreMenu = Boolean(
    !inPickerMode &&
      !node.capabilities.includes('restore') &&
      (onInspect ||
        (onDownload && canDownload) ||
        (onShare && node.capabilities.includes('share')) ||
        (onMove && node.capabilities.includes('move')) ||
        (onRename && node.capabilities.includes('rename')) ||
        (onTrash && node.capabilities.includes('trash')))
  );

  return (
    <div className="inline-flex items-center gap-0.5">
      {node.capabilities.includes('preview') && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          tabIndex={actionTabIndex}
          aria-label={`快速预览 ${node.name}`}
          tooltip="快速预览 (Space)"
          onClick={() => onPreview(node)}
        >
          <Eye className="size-4" />
        </Button>
      )}
      {!inPickerMode && node.capabilities.includes('restore') ? (
        <>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            tabIndex={actionTabIndex}
            aria-label={`恢复 ${node.name}`}
            tooltip="还原到原位置"
            onClick={() => onRestore(node)}
          >
            <RotateCcw className="size-3.5" />
            <span className="hidden sm:inline">还原</span>
          </Button>
          {node.capabilities.includes('purge') && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              tabIndex={actionTabIndex}
              aria-label={`彻底删除 ${node.name}`}
              tooltip="彻底删除"
              onClick={() => onPurge(node)}
              className="text-danger hover:text-danger"
            >
              <TrashAnimatedIcon className="size-4" />
            </Button>
          )}
        </>
      ) : (
        !inPickerMode && (
          <>
            {node.capabilities.includes('favorite') && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                tabIndex={actionTabIndex}
                aria-label={node.isFavorite ? `取消收藏 ${node.name}` : `收藏 ${node.name}`}
                aria-pressed={node.isFavorite}
                tooltip={node.isFavorite ? '取消收藏' : '收藏'}
                onClick={() => onFavorite(node)}
              >
                <Star className={cn('size-4', node.isFavorite && 'fill-warning text-warning')} />
              </Button>
            )}
            {onTrash && node.capabilities.includes('trash') && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                tabIndex={actionTabIndex}
                data-testid={`row-trash-${node.id}`}
                aria-label={`移至回收站 ${node.name}`}
                tooltip="移至回收站 (Delete)"
                onClick={() => onTrash(node)}
                className="text-muted-foreground hover:text-danger"
              >
                <Trash2 className="size-4" />
              </Button>
            )}
            {hasMoreMenu && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    tabIndex={actionTabIndex}
                    data-testid={`row-more-${node.id}`}
                    aria-label={`更多操作 ${node.name}`}
                    tooltip="更多操作"
                  >
                    <MoreHorizontal className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  {onInspect && (
                    <DropdownMenuItem onSelect={() => onInspect(node)}>
                      <Info className="size-4" />
                      显示简介与版本
                    </DropdownMenuItem>
                  )}
                  {onDownload && canDownload && (
                    <DropdownMenuItem onSelect={() => onDownload(node)}>
                      <Download className="size-4" />
                      下载到本地
                    </DropdownMenuItem>
                  )}
                  {onShare && node.capabilities.includes('share') && (
                    <DropdownMenuItem onSelect={() => onShare(node)}>
                      <Share2 className="size-4" />
                      管理共享…
                    </DropdownMenuItem>
                  )}
                  {onMove && node.capabilities.includes('move') && (
                    <DropdownMenuItem onSelect={() => onMove(node)}>
                      <FolderInput className="size-4" />
                      移动到…
                    </DropdownMenuItem>
                  )}
                  {onRename && node.capabilities.includes('rename') && (
                    <DropdownMenuItem onSelect={() => onRename(node)}>
                      <Pencil className="size-4" />
                      重命名…
                    </DropdownMenuItem>
                  )}
                  {onTrash && node.capabilities.includes('trash') && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onSelect={() => onTrash(node)}
                        className="text-danger focus:bg-danger-soft focus:text-danger"
                      >
                        <Trash2 className="size-4" />
                        移至回收站
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </>
        )
      )}
    </div>
  );
}
