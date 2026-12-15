import type { ReactNode } from 'react';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@swhi/system-ui';
import { buildPathMenu } from './buildFsMenu';
import type { FsMenuActionId } from './types';

export interface FsPathContextMenuProps {
  hasHistory: boolean;
  locationLabel: string;
  onCopyLocationLabel?: () => void;
  onEditPath?: () => void;
  onClearHistory?: () => void;
  children: ReactNode;
}

export function FsPathContextMenu({
  hasHistory,
  locationLabel,
  onCopyLocationLabel,
  onEditPath,
  onClearHistory,
  children,
}: FsPathContextMenuProps) {
  const built = buildPathMenu({ hasHistory });

  const runItem = (id: FsMenuActionId) => {
    switch (id) {
      case 'copyLocationLabel':
        if (onCopyLocationLabel) onCopyLocationLabel();
        else void navigator.clipboard.writeText(locationLabel).catch(() => undefined);
        break;
      case 'editPath':
        onEditPath?.();
        break;
      case 'clearHistory':
        onClearHistory?.();
        break;
      default:
        break;
    }
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div className="min-w-0 flex-1">{children}</div>
      </ContextMenuTrigger>
      <ContextMenuContent className="macos-popover-glass w-52 p-1">
        {built.items.map((item) => (
          <div key={item.id}>
            {item.separatorBefore ? <ContextMenuSeparator /> : null}
            <ContextMenuItem onSelect={() => runItem(item.id)}>{item.label}</ContextMenuItem>
          </div>
        ))}
      </ContextMenuContent>
    </ContextMenu>
  );
}
