import type { FileNode } from '@swhi/system-contracts';
import { Button, cn } from '@swhi/system-ui';
import { Check, Eye, RotateCcw, Star, TrashAnimatedIcon } from '@swhi/system-ui/icons';

export function SelectionCheckBadge({
  nodeId,
  selected,
  className,
  onToggle,
}: {
  nodeId: string;
  selected: boolean;
  className?: string;
  onToggle?: () => void;
}) {
  return (
    <span
      aria-hidden="true"
      data-testid={`select-check-${nodeId}`}
      onClick={(event) => {
        if (onToggle) {
          event.stopPropagation();
          onToggle();
        }
      }}
      className={cn(
        'grid size-4 shrink-0 place-items-center rounded border transition-colors',
        selected
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-muted-foreground/45 bg-background/90',
        className
      )}
    >
      {selected && <Check className="size-3" strokeWidth={3} />}
    </span>
  );
}

export interface NodeListRowActionsProps {
  node: FileNode;
  inPickerMode: boolean;
  actionTabIndex: number;
  onPreview: (node: FileNode) => void;
  onFavorite: (node: FileNode) => void;
  onPurge: (node: FileNode) => void;
  onRestore: (node: FileNode) => void;
}

export function NodeListRowActions({
  node,
  inPickerMode,
  actionTabIndex,
  onPreview,
  onFavorite,
  onPurge,
  onRestore,
}: NodeListRowActionsProps) {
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
        !inPickerMode &&
        node.capabilities.includes('favorite') && (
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
        )
      )}
    </div>
  );
}
