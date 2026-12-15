import type { ReactNode } from 'react';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@swhi/system-ui';
import type { FsViewMode } from '@swhi/system-ui';
import { buildBackgroundMenu } from './buildFsMenu';
import type { FsMenuActionId, MenuSource } from './types';

export interface FsBackgroundMenuHandlers {
  onClearSelection: () => void;
  onPaste?: () => void;
  onRefresh?: () => void;
  onSelectAll?: () => void;
  onAuthorizeLocal?: () => void;
  onRemoveLocalMount?: () => void;
  onViewMode?: (mode: FsViewMode) => void;
}

export interface FsBackgroundContextMenuProps extends FsBackgroundMenuHandlers {
  menuSource: MenuSource;
  canWrite: boolean;
  hasClipboard: boolean;
  hasLocalMount: boolean;
  hasActiveLocalMount?: boolean;
  children: ReactNode;
  className?: string;
}

export function FsBackgroundContextMenu({
  menuSource,
  canWrite,
  hasClipboard,
  hasLocalMount,
  hasActiveLocalMount = false,
  children,
  className,
  onClearSelection,
  onPaste,
  onRefresh,
  onSelectAll,
  onAuthorizeLocal,
  onRemoveLocalMount,
  onViewMode,
}: FsBackgroundContextMenuProps) {
  const built = buildBackgroundMenu({
    source: menuSource,
    canWrite,
    hasClipboard,
    hasLocalMount,
    hasActiveLocalMount,
  });

  const runItem = (id: FsMenuActionId) => {
    switch (id) {
      case 'paste':
        onPaste?.();
        break;
      case 'refresh':
        onRefresh?.();
        break;
      case 'selectAll':
        onSelectAll?.();
        break;
      case 'authorizeLocal':
        onAuthorizeLocal?.();
        break;
      case 'removeLocalMount':
        onRemoveLocalMount?.();
        break;
      case 'viewDetails':
        onViewMode?.('details');
        break;
      case 'viewList':
        onViewMode?.('list');
        break;
      case 'viewGrid':
        onViewMode?.('grid');
        break;
      case 'viewPhotos':
        onViewMode?.('photos');
        break;
      case 'viewColumns':
        onViewMode?.('columns');
        break;
      default:
        break;
    }
  };

  return (
    <ContextMenu
      onOpenChange={(open) => {
        if (open) onClearSelection();
      }}
    >
      <ContextMenuTrigger asChild>
        <div className={className ?? 'flex min-h-0 min-w-0 flex-1 flex-col'}>{children}</div>
      </ContextMenuTrigger>
      <ContextMenuContent className="macos-popover-glass w-52 p-1">
        {built.items.map((item) => (
          <div key={`${item.id}-${item.label}`}>
            {item.separatorBefore ? <ContextMenuSeparator /> : null}
            <ContextMenuItem onSelect={() => runItem(item.id)}>{item.label}</ContextMenuItem>
          </div>
        ))}
      </ContextMenuContent>
    </ContextMenu>
  );
}
