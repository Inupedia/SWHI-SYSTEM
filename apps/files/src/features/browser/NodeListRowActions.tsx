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
import { Ellipsis, Eye, Info, RotateCcw, Share2, Star, Trash2 } from '@swhi/system-ui/icons';

export interface NodeListRowActionsProps {
  node: FileNode;
  inPickerMode: boolean;
  actionTabIndex: number;
  onPreview: (node: FileNode) => void;
  onFavorite: (node: FileNode) => void;
  onShare?: (node: FileNode) => void;
  onInspect?: (node: FileNode) => void;
  onTrash: (node: FileNode) => void;
  onPurge: (node: FileNode) => void;
  onRestore: (node: FileNode) => void;
}

export function NodeListRowActions({
  node,
  inPickerMode,
  actionTabIndex,
  onPreview,
  onFavorite,
  onShare,
  onInspect,
  onTrash,
  onPurge,
  onRestore,
}: NodeListRowActionsProps) {
  const hasOverflowActions =
    !inPickerMode &&
    (Boolean(onInspect) ||
      (Boolean(onShare) && node.capabilities.includes('share')) ||
      node.capabilities.includes('trash') ||
      node.capabilities.includes('purge'));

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
              <Trash2 className="size-4" />
            </Button>
          )}
        </>
      ) : (
        <>
          {!inPickerMode && node.capabilities.includes('favorite') && (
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
          {hasOverflowActions && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  tabIndex={actionTabIndex}
                  aria-label={`更多操作 ${node.name}`}
                  tooltip="更多操作"
                >
                  <Ellipsis className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                {onInspect && (
                  <DropdownMenuItem onSelect={() => onInspect(node)}>
                    <Info className="size-4 text-muted-foreground" />
                    <span>显示简介</span>
                  </DropdownMenuItem>
                )}
                {onShare && node.capabilities.includes('share') && (
                  <DropdownMenuItem onSelect={() => onShare(node)}>
                    <Share2 className="size-4 text-muted-foreground" />
                    <span>管理共享…</span>
                  </DropdownMenuItem>
                )}
                {(onInspect || (onShare && node.capabilities.includes('share'))) &&
                  (node.capabilities.includes('trash') || node.capabilities.includes('purge')) && (
                    <DropdownMenuSeparator />
                  )}
                {node.capabilities.includes('trash') && (
                  <DropdownMenuItem
                    className="text-danger focus:text-danger"
                    onSelect={() => onTrash(node)}
                  >
                    <Trash2 className="size-4" />
                    <span>移至回收站</span>
                  </DropdownMenuItem>
                )}
                {node.capabilities.includes('purge') && (
                  <DropdownMenuItem
                    className="text-danger focus:text-danger"
                    onSelect={() => onPurge(node)}
                  >
                    <Trash2 className="size-4" />
                    <span>彻底删除…</span>
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </>
      )}
    </div>
  );
}
