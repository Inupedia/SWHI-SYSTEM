/** Context-menu surfaces (Arke-aligned; SWHI capability-cropped). V1–V3-Prep. */

export type MenuSurface = 'entry' | 'background' | 'path' | 'shelf';

export type MenuSource = 'enterprise' | 'trash' | 'local' | 'nas';

export type FsMenuActionId =
  | 'open'
  | 'preview'
  | 'openTab'
  | 'openSplit'
  | 'copyPeer'
  | 'movePeer'
  | 'shelf'
  | 'inspect'
  | 'copyRef'
  | 'download'
  | 'cut'
  | 'copy'
  | 'paste'
  | 'rename'
  | 'batchRename'
  | 'trash'
  | 'restore'
  | 'purge'
  | 'refresh'
  | 'selectAll'
  | 'authorizeLocal'
  | 'removeLocalMount'
  | 'viewDetails'
  | 'viewList'
  | 'viewGrid'
  | 'viewPhotos'
  | 'viewColumns'
  | 'copyLocationLabel'
  | 'editPath'
  | 'clearHistory'
  | 'shelfRemove'
  | 'shelfReveal'
  | 'localRename'
  | 'localDelete'
  | 'openWith'
  | 'revealInOs';

export type ActionRowActionId =
  | 'cut'
  | 'copy'
  | 'rename'
  | 'batchRename'
  | 'delete'
  | 'restore'
  | 'purge'
  | 'localRename'
  | 'localDelete';

export interface MenuItemSpec {
  id: FsMenuActionId;
  label: string;
  /** Visual separator before this item */
  separatorBefore?: boolean;
  destructive?: boolean;
  /** Only for entry menus — folder vs file gating */
  whenKind?: 'file' | 'folder' | 'any';
}

export interface ActionRowSpec {
  id: ActionRowActionId;
  label: string;
  destructive?: boolean;
}

/** Runtime capability slice used for V3-Prep gating */
export interface MenuCapabilities {
  localDisks: boolean;
  nativeRecycleBin: boolean;
  openWithNativeApp: boolean;
}

export const WEB_MENU_CAPABILITIES: MenuCapabilities = {
  localDisks: false,
  nativeRecycleBin: false,
  openWithNativeApp: false,
};

export interface EntryMenuContext {
  source: MenuSource;
  /** Multi-select: primary entry still drives open/preview kind */
  entryKind: 'file' | 'folder';
  selectionCount: number;
  canWrite: boolean;
  hasClipboard: boolean;
  /** Split pane active — enables peer copy/move */
  splitActive?: boolean;
  /** Peer pane can accept paste (enterprise writable) */
  peerCanWrite?: boolean;
  capabilities?: MenuCapabilities;
  /** Selected folder is a virtual-root mount grant */
  isLocalMountRoot?: boolean;
}

export interface BackgroundMenuContext {
  source: MenuSource;
  canWrite: boolean;
  hasClipboard: boolean;
  /** At least one local mount authorized */
  hasLocalMount: boolean;
  /** Currently browsing inside a specific mount (not virtual root) */
  hasActiveLocalMount?: boolean;
}

export interface PathMenuContext {
  hasHistory: boolean;
}

export interface ShelfMenuContext {
  inactive?: boolean;
}

export interface BuiltEntryMenu {
  actionRow: ActionRowSpec[];
  items: MenuItemSpec[];
}

export interface BuiltBackgroundMenu {
  items: MenuItemSpec[];
}

export interface BuiltPathMenu {
  items: MenuItemSpec[];
}

export interface BuiltShelfMenu {
  items: MenuItemSpec[];
}
