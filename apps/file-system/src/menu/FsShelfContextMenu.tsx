import type { ReactNode } from 'react';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@swhi/system-ui';
import { buildShelfMenu } from './buildFsMenu';
import type { FsMenuActionId } from './types';

export interface FsShelfContextMenuProps {
  bindingId: string;
  inactive?: boolean;
  onReveal?: (bindingId: string) => void;
  onRemove?: (bindingId: string) => void;
  children: ReactNode;
}

export function FsShelfContextMenu({
  bindingId,
  inactive,
  onReveal,
  onRemove,
  children,
}: FsShelfContextMenuProps) {
  const built = buildShelfMenu({ inactive });

  const runItem = (id: FsMenuActionId) => {
    switch (id) {
      case 'shelfReveal':
        onReveal?.(bindingId);
        break;
      case 'shelfRemove':
        onRemove?.(bindingId);
        break;
      default:
        break;
    }
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent className="macos-popover-glass w-48 p-1">
        {built.items.map((item) => (
          <div key={item.id}>
            {item.separatorBefore ? <ContextMenuSeparator /> : null}
            <ContextMenuItem
              className={
                item.destructive
                  ? 'text-destructive focus:bg-destructive/10 focus:text-destructive'
                  : undefined
              }
              onSelect={() => runItem(item.id)}
            >
              {item.label}
            </ContextMenuItem>
          </div>
        ))}
      </ContextMenuContent>
    </ContextMenu>
  );
}
