import type { SdkContextMenuEntry, WindowInstance } from '@swhi/system-contracts';
import {
  selectFocusWindowUiAction,
  selectShowDesktopUiAction,
  selectVisibleWindows,
  type SystemCore,
} from '@swhi/system-core';
import { captureClipboardPasteOrigin } from '../clipboard/clipboard-target-registry';
import {
  openSpotlightWithQuery,
  openSystemSettings,
} from '../desktop/shell-surface-actions';
import {
  getWidgetBoardEditMode,
  toggleWidgetBoardEditMode,
} from '../widgets/useWidgetBoardEditState';

export interface BuiltHostMenu {
  readonly items: SdkContextMenuEntry[];
  readonly handlers: Map<string, () => void>;
}

export function buildDesktopWallpaperContextMenu(core: SystemCore): BuiltHostMenu {
  const state = core.getState();
  const showDesktopAction = selectShowDesktopUiAction(state);
  const editingWidgets = getWidgetBoardEditMode();
  const handlers = new Map<string, () => void>();

  const items: SdkContextMenuEntry[] = [
    {
      kind: 'item',
      id: 'desktop:toggle-widgets-edit',
      label: editingWidgets ? '完成桌面编辑' : '编辑桌面小组件',
      icon: 'layout-grid',
    },
    {
      kind: 'item',
      id: 'desktop:appearance-settings',
      label: '更换壁纸与外观…',
      icon: 'palette',
    },
    { kind: 'separator', id: 'desktop:sep-1' },
    {
      kind: 'item',
      id: 'desktop:open-spotlight',
      label: '全局搜索',
      icon: 'search',
      shortcut: '⌘K',
    },
    {
      kind: 'item',
      id: 'desktop:open-clipboard',
      label: '打开粘贴板',
      icon: 'clipboard-list',
      shortcut: '⌥⇧V',
    },
    {
      kind: 'item',
      id: 'desktop:mission-control',
      label: '调度中心',
      icon: 'layers',
      shortcut: 'F3',
    },
  ];

  handlers.set('desktop:toggle-widgets-edit', () => {
    toggleWidgetBoardEditMode();
  });
  handlers.set('desktop:appearance-settings', () => {
    openSystemSettings(core, 'appearance');
  });
  handlers.set('desktop:open-spotlight', () => {
    openSpotlightWithQuery(core);
  });
  handlers.set('desktop:open-clipboard', () => {
    captureClipboardPasteOrigin(state.focusedWindowId);
    core.setOverlay('clipboard');
  });
  handlers.set('desktop:mission-control', () => {
    core.toggleOverlay('mission-control');
  });

  if (showDesktopAction !== 'disabled') {
    items.push({
      kind: 'item',
      id: 'desktop:show-desktop',
      label: showDesktopAction === 'restore' ? '恢复桌面窗口' : '显示桌面',
      icon: 'eye',
      shortcut: '⌥D',
    });
    handlers.set('desktop:show-desktop', () => {
      core.toggleShowDesktop();
    });
  }

  items.push(
    { kind: 'separator', id: 'desktop:sep-2' },
    {
      kind: 'item',
      id: 'desktop:system-settings',
      label: '系统设置…',
      icon: 'settings',
    }
  );
  handlers.set('desktop:system-settings', () => {
    openSystemSettings(core);
  });

  return { items, handlers };
}

export function buildAppWindowTitlebarContextMenu(input: {
  core: SystemCore;
  win: WindowInstance;
  edgeSnapEnabled: boolean;
  onRequestClose: () => void;
}): BuiltHostMenu {
  const { core, win, edgeSnapEnabled, onRequestClose } = input;
  const state = core.getState();
  const isMaximized = win.mode === 'maximized';
  const isSnapped = win.mode === 'normal' && Boolean(win.snapZone);
  const focusAction = selectFocusWindowUiAction(state);
  const visibleCount =
    selectVisibleWindows(state).length +
    (state.settingsOpen && !state.settingsMinimized ? 1 : 0);
  const canFocusCurrent = visibleCount > 1 || focusAction === 'restore-others';

  const handlers = new Map<string, () => void>();
  const items: SdkContextMenuEntry[] = [
    {
      kind: 'item',
      id: 'win:minimize',
      label: '最小化',
      icon: 'minimize',
      shortcut: '⌘M',
    },
    {
      kind: 'item',
      id: 'win:maximize-restore',
      label: isMaximized || isSnapped ? '还原窗口尺寸' : '最大化',
      icon: isMaximized || isSnapped ? 'restore' : 'maximize',
      disabled: !win.maximizable && !isSnapped,
    },
  ];

  handlers.set('win:minimize', () => {
    core.minimizeWindow(win.id);
  });
  handlers.set('win:maximize-restore', () => {
    core.focusWindow(win.id);
    if (isSnapped) {
      core.restoreWindow(win.id);
    } else {
      core.maximizeWindow(win.id);
    }
  });

  if (edgeSnapEnabled && win.resizable) {
    items.push(
      {
        kind: 'item',
        id: 'win:snap-left',
        label: '左半屏并排',
        icon: 'panel-left',
        checked: win.snapZone === 'left',
      },
      {
        kind: 'item',
        id: 'win:snap-right',
        label: '右半屏并排',
        icon: 'panel-right',
        checked: win.snapZone === 'right',
      }
    );
    handlers.set('win:snap-left', () => {
      core.focusWindow(win.id);
      core.snapWindow(win.id, 'left');
    });
    handlers.set('win:snap-right', () => {
      core.focusWindow(win.id);
      core.snapWindow(win.id, 'right');
    });
  }

  if (canFocusCurrent) {
    const isRestoringThis =
      focusAction === 'restore-others' && state.focusedWindowId === win.id;
    items.push({
      kind: 'item',
      id: 'win:focus-current',
      label: isRestoringThis ? '恢复其他窗口' : '专注当前窗口',
      icon: 'focus',
      shortcut: '⌥⌘H',
    });
    handlers.set('win:focus-current', () => {
      // Focus the right-clicked window FIRST so toggling focus mode hides OTHERS, not this window!
      core.focusWindow(win.id);
      core.toggleFocusCurrentWindow();
    });
  }

  items.push(
    { kind: 'separator', id: 'win:sep-close' },
    {
      kind: 'item',
      id: 'win:close',
      label: '关闭窗口',
      icon: 'close',
      shortcut: '⌘W',
      tone: 'destructive',
    }
  );
  handlers.set('win:close', () => {
    onRequestClose();
  });

  return { items, handlers };
}

export function buildSettingsTitlebarContextMenu(input: {
  core: SystemCore;
  maximized: boolean;
  onToggleMaximize: () => void;
}): BuiltHostMenu {
  const { core, maximized, onToggleMaximize } = input;
  const state = core.getState();
  const focusAction = selectFocusWindowUiAction(state);
  const visibleCount =
    selectVisibleWindows(state).length +
    (state.settingsOpen && !state.settingsMinimized ? 1 : 0);
  const canFocusCurrent = visibleCount > 1 || focusAction === 'restore-others';

  const handlers = new Map<string, () => void>();
  const items: SdkContextMenuEntry[] = [
    {
      kind: 'item',
      id: 'settings:minimize',
      label: '最小化',
      icon: 'minimize',
      shortcut: '⌘M',
    },
    {
      kind: 'item',
      id: 'settings:maximize-restore',
      label: maximized ? '还原窗口尺寸' : '最大化',
      icon: maximized ? 'restore' : 'maximize',
    },
  ];

  handlers.set('settings:minimize', () => {
    core.setSettingsMinimized(true);
  });
  handlers.set('settings:maximize-restore', () => {
    core.focusSettings();
    onToggleMaximize();
  });

  if (canFocusCurrent) {
    items.push({
      kind: 'item',
      id: 'settings:focus-current',
      label: focusAction === 'restore-others' ? '恢复其他窗口' : '专注当前窗口',
      icon: 'focus',
      shortcut: '⌥⌘H',
    });
    handlers.set('settings:focus-current', () => {
      core.focusSettings();
      core.toggleFocusCurrentWindow();
    });
  }

  items.push(
    { kind: 'separator', id: 'settings:sep-close' },
    {
      kind: 'item',
      id: 'settings:close',
      label: '关闭窗口',
      icon: 'close',
      shortcut: '⌘W',
      tone: 'destructive',
    }
  );
  handlers.set('settings:close', () => {
    core.setSettingsOpen(false);
  });

  return { items, handlers };
}
