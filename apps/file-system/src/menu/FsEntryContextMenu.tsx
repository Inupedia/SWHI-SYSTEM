import type { ReactNode } from 'react';
import {
  ContextMenu,
  ContextMenuActionRow,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@swhi/system-ui';
import { Copy, Pencil, RotateCcw, Scissors, Trash2 } from '@swhi/system-ui/icons';
import type { FsEntry } from '@swhi/file-system-contracts';
import { mountIdFromLocalEntryId } from '../lib/local-grants';
import { buildEntryMenu } from './buildFsMenu';
import type {
  ActionRowActionId,
  FsMenuActionId,
  MenuCapabilities,
  MenuSource,
} from './types';
import { WEB_MENU_CAPABILITIES } from './types';
import { useContextMenuFlip } from './useContextMenuFlip';

const ACTION_ICONS = {
  cut: Scissors,
  copy: Copy,
  rename: Pencil,
  batchRename: Pencil,
  delete: Trash2,
  restore: RotateCcw,
  purge: Trash2,
  localRename: Pencil,
  localDelete: Trash2,
} as const satisfies Record<ActionRowActionId, typeof Scissors>;

export interface FsEntryMenuHandlers {
  onActivate: (id: string, mode: 'replace' | 'toggle' | 'range') => void;
  onOpen: (entry: FsEntry) => void;
  onPreview?: (entry: FsEntry) => void;
  onOpenTab?: (entry: FsEntry) => void;
  onOpenSplit?: (entry: FsEntry) => void;
  onCopyPeer?: () => void;
  onMovePeer?: () => void;
  onShelf?: () => void;
  onInspect?: () => void;
  onCopyRef?: () => void;
  onDownload?: () => void;
  onCut?: () => void;
  onCopy?: () => void;
  onRename?: () => void;
  onBatchRename?: () => void;
  onTrash?: () => void;
  onRestore?: () => void;
  onPurge?: () => void;
  onRemoveLocalMount?: (mountId: string) => void;
}

export interface FsEntryContextMenuProps extends FsEntryMenuHandlers {
  entry: FsEntry;
  menuSource: MenuSource;
  canWrite: boolean;
  selectedIds: ReadonlySet<string>;
  selectionCount: number;
  hasClipboard: boolean;
  splitActive?: boolean;
  peerCanWrite?: boolean;
  capabilities?: MenuCapabilities;
  isLocalMountRoot?: boolean;
  children: ReactNode;
}

export function FsEntryContextMenu({
  entry,
  menuSource,
  canWrite,
  selectedIds,
  selectionCount,
  hasClipboard,
  splitActive = false,
  peerCanWrite = false,
  capabilities = WEB_MENU_CAPABILITIES,
  isLocalMountRoot = false,
  children,
  onActivate,
  onOpen,
  onPreview,
  onOpenTab,
  onOpenSplit,
  onCopyPeer,
  onMovePeer,
  onShelf,
  onInspect,
  onCopyRef,
  onDownload,
  onCut,
  onCopy,
  onRename,
  onBatchRename,
  onTrash,
  onRestore,
  onPurge,
  onRemoveLocalMount,
}: FsEntryContextMenuProps) {
  const built = buildEntryMenu({
    source: menuSource,
    entryKind: entry.kind === 'folder' ? 'folder' : 'file',
    selectionCount: selectedIds.has(entry.id) ? selectionCount : 1,
    canWrite,
    hasClipboard,
    splitActive,
    peerCanWrite,
    capabilities,
    isLocalMountRoot,
  });

  const { attachBottom, contentRef } = useContextMenuFlip();

  const ensureSelected = () => {
    if (!selectedIds.has(entry.id)) {
      onActivate(entry.id, 'replace');
    }
  };

  const runActionRow = (id: ActionRowActionId) => {
    ensureSelected();
    switch (id) {
      case 'cut':
        onCut?.();
        break;
      case 'copy':
        onCopy?.();
        break;
      case 'rename':
        onRename?.();
        break;
      case 'batchRename':
        onBatchRename?.();
        break;
      case 'delete':
        onTrash?.();
        break;
      case 'restore':
        onRestore?.();
        break;
      case 'purge':
        onPurge?.();
        break;
      case 'localRename':
      case 'localDelete':
        /* V3-Prep: gated off on Web; Companion wires later */
        break;
    }
  };

  const runItem = (id: FsMenuActionId) => {
    ensureSelected();
    switch (id) {
      case 'open':
        onOpen(entry);
        break;
      case 'preview':
        onPreview?.(entry);
        break;
      case 'openTab':
        onOpenTab?.(entry);
        break;
      case 'openSplit':
        onOpenSplit?.(entry);
        break;
      case 'copyPeer':
        onCopyPeer?.();
        break;
      case 'movePeer':
        onMovePeer?.();
        break;
      case 'shelf':
        onShelf?.();
        break;
      case 'inspect':
        onInspect?.();
        break;
      case 'copyRef':
        onCopyRef?.();
        break;
      case 'download':
        onDownload?.();
        break;
      case 'copy':
        onCopy?.();
        break;
      case 'batchRename':
        onBatchRename?.();
        break;
      case 'trash':
        onTrash?.();
        break;
      case 'restore':
        onRestore?.();
        break;
      case 'purge':
        onPurge?.();
        break;
      case 'removeLocalMount': {
        const mountId = mountIdFromLocalEntryId(entry.id);
        if (mountId) onRemoveLocalMount?.(mountId);
        break;
      }
      default:
        break;
    }
  };

  const actionRow =
    built.actionRow.length > 0 ? (
      <ContextMenuActionRow
        attachBottom={attachBottom}
        className="shrink-0"
        actions={built.actionRow.map((action) => ({
          id: action.id,
          label: action.label,
          icon: ACTION_ICONS[action.id],
          destructive: action.destructive,
          onSelect: () => runActionRow(action.id),
        }))}
      />
    ) : null;

  const itemList = (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1">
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
    </div>
  );

  return (
    <ContextMenu
      onOpenChange={(open) => {
        if (open) ensureSelected();
      }}
    >
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent
        ref={contentRef}
        className="w-56 p-0"
        /* Pointer-anchored like Arke; avoid offset drift from the row box */
        sideOffset={0}
        collisionPadding={12}
      >
        {/* Down: ActionRow on top (near pointer). Up: ActionRow at bottom. */}
        {!attachBottom ? actionRow : null}
        {itemList}
        {attachBottom ? actionRow : null}
      </ContextMenuContent>
    </ContextMenu>
  );
}
