import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@swhi/system-ui';
import { Ellipsis, Eye, Layers, RotateCcw, Trash2 } from '@swhi/system-ui/icons';

export interface FsSelectionBarProps {
  selectionCount: number;
  selectedSummary: string;
  trashMode: boolean;
  canPreview: boolean;
  onPreview: () => void;
  onShelf: () => void;
  onTrash: () => void;
  onRestore: () => void;
  onPurge: () => void;
  onUnbind: () => void;
  deleteIntent: 'unbind' | 'enterprise' | 'local' | null;
  onClearDeleteIntent: () => void;
  /** Optional location hint when nothing is selected (always-on context strip). */
  locationHint?: string;
  itemCount?: number;
  /** Hide destructive/shelf actions (e.g. inactive right pane). */
  actionsDisabled?: boolean;
}

/**
 * Always-on context strip (Arke-like): location/count when idle,
 * icon-dense selection actions when items are selected.
 */
export function FsSelectionBar({
  selectionCount,
  selectedSummary,
  trashMode,
  canPreview,
  onPreview,
  onShelf,
  onTrash,
  onRestore,
  onPurge,
  onUnbind,
  deleteIntent,
  onClearDeleteIntent,
  locationHint,
  itemCount,
  actionsDisabled = false,
}: FsSelectionBarProps) {
  const hasSelection = selectionCount > 0;

  return (
    <>
      <div className="flex h-7 min-h-7 flex-wrap items-center gap-1 border-b border-border/40 px-2">
        {hasSelection ? (
          <>
            <span className="text-caption text-muted-foreground">已选</span>
            <span className="min-w-0 truncate text-control font-medium text-foreground tabular">
              {selectedSummary || `${selectionCount}`}
            </span>
            <div className="ml-auto flex flex-wrap items-center gap-0.5">
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                disabled={actionsDisabled || !canPreview}
                aria-label="预览"
                onClick={onPreview}
              >
                <Eye className="size-3.5" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                disabled={actionsDisabled}
                aria-label="暂存"
                onClick={onShelf}
              >
                <Layers className="size-3.5" aria-hidden="true" />
              </Button>
              {trashMode ? (
                <>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    disabled={actionsDisabled}
                    aria-label="恢复"
                    onClick={onRestore}
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    disabled={actionsDisabled}
                    aria-label="永久删除"
                    onClick={onPurge}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    disabled={actionsDisabled}
                    aria-label="删除"
                    onClick={onTrash}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        disabled={actionsDisabled}
                        aria-label="更多操作"
                      >
                        <Ellipsis className="size-3.5" aria-hidden="true" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="macos-popover-glass">
                      <DropdownMenuItem onSelect={onUnbind}>解绑引用</DropdownMenuItem>
                      <DropdownMenuItem disabled>删除本地文件（不可用）</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              )}
            </div>
          </>
        ) : (
          <>
            <span className="min-w-0 truncate text-caption text-muted-foreground">
              {locationHint || '当前位置'}
            </span>
            {typeof itemCount === 'number' ? (
              <span className="ml-auto text-caption tabular text-muted-foreground">
                {itemCount} 项
              </span>
            ) : null}
          </>
        )}
      </div>

      {deleteIntent === 'unbind' ? (
        <div
          className="border-b border-border/50 px-2 py-1 text-caption text-muted-foreground"
          role="status"
        >
          仅移除 Shelf 绑定，不删除文件。
          <Button className="ml-2" size="sm" variant="ghost" onClick={onClearDeleteIntent}>
            关闭
          </Button>
        </div>
      ) : null}
    </>
  );
}
