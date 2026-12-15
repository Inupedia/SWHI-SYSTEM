import type {
  ActionRowSpec,
  BackgroundMenuContext,
  BuiltBackgroundMenu,
  BuiltEntryMenu,
  BuiltPathMenu,
  BuiltShelfMenu,
  EntryMenuContext,
  MenuCapabilities,
  MenuItemSpec,
  MenuSource,
  PathMenuContext,
  ShelfMenuContext,
} from './types';
import { WEB_MENU_CAPABILITIES } from './types';

export function menuSourceFromSection(section: string): MenuSource | null {
  if (section === 'trash') return 'trash';
  if (section === 'local') return 'local';
  if (section === 'nas') return 'nas';
  if (section === 'personal' || section === 'project' || section === 'shared') {
    return 'enterprise';
  }
  return null;
}

function capsOf(ctx: EntryMenuContext): MenuCapabilities {
  return ctx.capabilities ?? WEB_MENU_CAPABILITIES;
}

function filterByKind(items: MenuItemSpec[], kind: 'file' | 'folder'): MenuItemSpec[] {
  return items.filter((item) => !item.whenKind || item.whenKind === 'any' || item.whenKind === kind);
}

/** Enterprise / writable ActionRow: Cut · Copy · Rename|BatchRename · Delete */
function enterpriseActionRow(canWrite: boolean, selectionCount: number): ActionRowSpec[] {
  if (!canWrite) {
    return [{ id: 'copy', label: '复制' }];
  }
  const renameAction: ActionRowSpec =
    selectionCount > 1
      ? { id: 'batchRename', label: '批量重命名' }
      : { id: 'rename', label: '重命名' };
  return [
    { id: 'cut', label: '剪切' },
    { id: 'copy', label: '复制' },
    renameAction,
    { id: 'delete', label: '删除', destructive: true },
  ];
}

function trashActionRow(): ActionRowSpec[] {
  return [
    { id: 'restore', label: '恢复' },
    { id: 'purge', label: '彻底删除', destructive: true },
  ];
}

function readOnlyActionRow(): ActionRowSpec[] {
  return [{ id: 'copy', label: '复制' }];
}

/** When Companion grants local write (FS-N2), ActionRow exposes local rename/delete. */
function localWriteActionRow(capabilities: MenuCapabilities): ActionRowSpec[] {
  if (!capabilities.localDisks) return readOnlyActionRow();
  return [
    { id: 'copy', label: '复制' },
    { id: 'localRename', label: '重命名' },
    {
      id: 'localDelete',
      label: capabilities.nativeRecycleBin ? '删除' : '删除原件',
      destructive: true,
    },
  ];
}

export function buildEntryMenu(ctx: EntryMenuContext): BuiltEntryMenu {
  const {
    source,
    entryKind,
    canWrite,
    selectionCount,
    splitActive = false,
    peerCanWrite = false,
    isLocalMountRoot = false,
  } = ctx;
  const capabilities = capsOf(ctx);

  if (source === 'trash') {
    const items: MenuItemSpec[] = [
      { id: 'inspect', label: '显示简介' },
      { id: 'copyRef', label: '复制资源引用' },
      { id: 'restore', label: '恢复', separatorBefore: true },
      { id: 'purge', label: '彻底删除…', destructive: true },
    ];
    return {
      actionRow: trashActionRow(),
      items: filterByKind(items, entryKind),
    };
  }

  if (source === 'local' || source === 'nas') {
    const items: MenuItemSpec[] = [];
    if (entryKind === 'folder') {
      items.push(
        { id: 'open', label: '打开', whenKind: 'folder' },
        { id: 'openTab', label: '在新标签打开', whenKind: 'folder' },
        { id: 'openSplit', label: '在另一窗格打开', whenKind: 'folder' }
      );
    } else {
      items.push(
        { id: 'preview', label: '快速预览', whenKind: 'file' },
        { id: 'open', label: '打开', whenKind: 'file' }
      );
    }
    items.push({ id: 'shelf', label: '加入暂存架' }, { id: 'inspect', label: '显示简介' });

    if (isLocalMountRoot && entryKind === 'folder') {
      items.push({
        id: 'removeLocalMount',
        label: '移除此位置…',
        separatorBefore: true,
        destructive: true,
      });
    }

    if (capabilities.openWithNativeApp) {
      items.push({ id: 'openWith', label: '打开方式…', separatorBefore: true });
    }
    if (capabilities.localDisks) {
      items.push({ id: 'revealInOs', label: '在系统中显示' });
      items.push({
        id: 'localRename',
        label: '重命名',
        separatorBefore: true,
      });
      items.push({
        id: 'localDelete',
        label: '删除本地原件…',
        destructive: true,
      });
    } else if (!isLocalMountRoot) {
      items.push({ id: 'copy', label: '复制', separatorBefore: true });
    }

    return {
      actionRow: localWriteActionRow(capabilities),
      items: filterByKind(items, entryKind),
    };
  }

  // enterprise
  const items: MenuItemSpec[] = [];
  if (entryKind === 'folder') {
    items.push(
      { id: 'open', label: '打开', whenKind: 'folder' },
      { id: 'openTab', label: '在新标签打开', whenKind: 'folder' },
      { id: 'openSplit', label: '在另一窗格打开', whenKind: 'folder' }
    );
  } else {
    items.push(
      { id: 'preview', label: '快速预览', whenKind: 'file' },
      { id: 'open', label: '打开', whenKind: 'file' },
      { id: 'download', label: '下载', whenKind: 'file' }
    );
  }

  items.push(
    { id: 'shelf', label: '加入暂存架' },
    { id: 'inspect', label: '显示简介' },
    { id: 'copyRef', label: '复制资源引用' }
  );

  if (splitActive && peerCanWrite) {
    items.push(
      { id: 'copyPeer', label: '复制到另一窗格', separatorBefore: true },
      ...(canWrite ? [{ id: 'movePeer' as const, label: '移动到另一窗格' }] : [])
    );
  }

  if (canWrite) {
    if (selectionCount > 1) {
      items.push({
        id: 'batchRename',
        label: '批量重命名…',
        separatorBefore: true,
      });
    }
    items.push({
      id: 'trash',
      label: '移入企业回收站',
      separatorBefore: selectionCount <= 1,
      destructive: true,
    });
  }

  return {
    actionRow: enterpriseActionRow(canWrite, selectionCount),
    items: filterByKind(items, entryKind),
  };
}

export function buildBackgroundMenu(ctx: BackgroundMenuContext): BuiltBackgroundMenu {
  const { source, canWrite, hasClipboard, hasActiveLocalMount = false } = ctx;
  const items: MenuItemSpec[] = [];

  if (source === 'local') {
    items.push({
      id: 'authorizeLocal',
      label: '添加本地目录…',
    });
    if (hasActiveLocalMount) {
      items.push({
        id: 'removeLocalMount',
        label: '移除此位置…',
        destructive: true,
      });
    }
  }

  if (source === 'enterprise' && canWrite && hasClipboard) {
    items.push({ id: 'paste', label: '粘贴' });
  }

  if (items.length > 0) {
    items.push({ id: 'refresh', label: '刷新', separatorBefore: true });
  } else {
    items.push({ id: 'refresh', label: '刷新' });
  }

  items.push(
    { id: 'selectAll', label: '全选' },
    { id: 'viewDetails', label: '详细信息', separatorBefore: true },
    { id: 'viewList', label: '列表' },
    { id: 'viewGrid', label: '图标' },
    { id: 'viewColumns', label: '分栏' },
    { id: 'viewPhotos', label: '照片' }
  );

  return { items };
}

export function buildPathMenu(ctx: PathMenuContext): BuiltPathMenu {
  const items: MenuItemSpec[] = [
    { id: 'copyLocationLabel', label: '复制当前位置' },
    { id: 'editPath', label: '编辑地址' },
  ];
  if (ctx.hasHistory) {
    items.push({ id: 'clearHistory', label: '清除历史', separatorBefore: true });
  }
  return { items };
}

export function buildShelfMenu(ctx: ShelfMenuContext = {}): BuiltShelfMenu {
  const items: MenuItemSpec[] = [];
  if (!ctx.inactive) {
    items.push({ id: 'shelfReveal', label: '定位到文件' });
  }
  items.push({
    id: 'shelfRemove',
    label: '从暂存架移除',
    separatorBefore: items.length > 0,
    destructive: true,
  });
  return { items };
}

/** Stable id list for snapshot tests */
export function entryMenuIds(built: BuiltEntryMenu): {
  actionRow: string[];
  items: string[];
} {
  return {
    actionRow: built.actionRow.map((a) => a.id),
    items: built.items.map((i) => i.id),
  };
}

export function backgroundMenuIds(built: BuiltBackgroundMenu): string[] {
  return built.items.map((i) => i.id);
}

export function pathMenuIds(built: BuiltPathMenu): string[] {
  return built.items.map((i) => i.id);
}

export function shelfMenuIds(built: BuiltShelfMenu): string[] {
  return built.items.map((i) => i.id);
}
