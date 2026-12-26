import type React from 'react';
import {
  canSnapToZone,
  selectFocusedWindow,
  selectFocusWindowActionState,
  selectShowDesktopActionState,
  selectVisibleWindows,
  type SystemCore,
  type SystemState,
} from '@swhi/system-core';
import {
  ClipboardList,
  Columns2,
  Eye,
  EyeOff,
  LayoutGrid,
  Lock,
  LogOut,
  Minimize2,
  Moon,
  PanelLeft,
  PanelRight,
  RefreshCw,
  RotateCcw,
  Settings,
  Sun,
} from '@swhi/system-ui/icons';
import { captureClipboardPasteOrigin } from '../clipboard/clipboard-target-registry';
import type { WorkspaceController } from '../services/workspace-controller';

export interface BuiltinSpotlightCommandItem {
  id: string;
  kind: 'command';
  mode: 'system';
  section: string;
  badge: string;
  title: string;
  subtitle: string;
  keywords: string[];
  Icon: React.ComponentType<{ className?: string }>;
  execute: () => void | Promise<void>;
}

export function buildBuiltinSpotlightCommands(input: {
  core: SystemCore;
  workspace: WorkspaceController;
  resolvedTheme: 'light' | 'dark';
  systemState?: SystemState;
}): BuiltinSpotlightCommandItem[] {
  const { core, workspace, resolvedTheme } = input;
  const state = input.systemState ?? core.getState();
  const showDesktopState = selectShowDesktopActionState(state);
  const focusWindowState = selectFocusWindowActionState(state);
  const focusedWin = selectFocusedWindow(state);
  const resizableVisibleCount = selectVisibleWindows(state).filter((w) => w.resizable).length;
  const canSnapFocusedHorizontal = Boolean(
    focusedWin &&
      focusedWin.resizable &&
      canSnapToZone('left', state.workArea) &&
      canSnapToZone('right', state.workArea)
  );
  const canTileTwo =
    resizableVisibleCount >= 2 &&
    canSnapToZone('left', state.workArea) &&
    canSnapToZone('right', state.workArea);

  const viewCommands: BuiltinSpotlightCommandItem[] = [];

  if (!focusWindowState.disabled) {
    const isRestore = focusWindowState.mode === 'restore-others';
    viewCommands.push({
      id: 'cmd:focus-current-window',
      kind: 'command',
      mode: 'system',
      section: '窗口视图',
      badge: '视图',
      title: isRestore ? '恢复其他窗口' : '收起其他窗口（专注当前窗口）',
      subtitle: isRestore
        ? '将刚才因专注模式收起的背景窗口按原层级恢复'
        : '仅保留当前最前聚焦窗口，批量收起其余背景窗口（快捷键 ⌃⌥H）',
      keywords: ['专注', 'zhuanzhu', 'focus', 'hide', '隐藏', '收起', '其他窗口'],
      Icon: isRestore ? Eye : EyeOff,
      execute: () => {
        core.toggleFocusCurrentWindow();
        core.setOverlay('none');
      },
    });
  }

  if (canSnapFocusedHorizontal && focusedWin) {
    const targetWindowId = focusedWin.id;
    viewCommands.push(
      {
        id: 'cmd:snap-left',
        kind: 'command',
        mode: 'system',
        section: '窗口视图',
        badge: '视图',
        title: '当前窗口贴靠左半屏',
        subtitle: `将「${focusedWin.title}」吸附至工作区左侧 50%`,
        keywords: ['左半屏', 'zuobanping', '分屏', 'fenping', 'left', 'snap', '左'],
        Icon: PanelLeft,
        execute: () => {
          core.snapWindow(targetWindowId, 'left');
          core.setOverlay('none');
        },
      },
      {
        id: 'cmd:snap-right',
        kind: 'command',
        mode: 'system',
        section: '窗口视图',
        badge: '视图',
        title: '当前窗口贴靠右半屏',
        subtitle: `将「${focusedWin.title}」吸附至工作区右侧 50%`,
        keywords: ['右半屏', 'youbanping', '分屏', 'fenping', 'right', 'snap', '右'],
        Icon: PanelRight,
        execute: () => {
          core.snapWindow(targetWindowId, 'right');
          core.setOverlay('none');
        },
      }
    );
  }

  if (focusedWin) {
    const targetWindowId = focusedWin.id;
    viewCommands.push({
      id: 'cmd:center-window',
      kind: 'command',
      mode: 'system',
      section: '窗口视图',
      badge: '视图',
      title: '当前窗口居中默认尺寸',
      subtitle: `将「${focusedWin.title}」还原为居中自由窗口`,
      keywords: ['居中', 'juzhong', '还原', 'center', 'restore', '默认尺寸'],
      Icon: RotateCcw,
      execute: () => {
        core.centerWindow(targetWindowId);
        core.setOverlay('none');
      },
    });
  }

  if (canTileTwo) {
    viewCommands.push({
      id: 'cmd:tile-two-windows',
      kind: 'command',
      mode: 'system',
      section: '窗口视图',
      badge: '视图',
      title: '双窗左右并排',
      subtitle: '将当前最前两个窗口按 50% / 50% 左右并排对照',
      keywords: ['并排', 'bingpai', '双窗', '分屏', 'fenping', 'tile', 'split'],
      Icon: Columns2,
      execute: () => {
        core.tileTwoWindows();
        core.setOverlay('none');
      },
    });
  }

  return [
    {
      id: 'cmd:clipboard',
      kind: 'command',
      mode: 'system',
      section: '系统命令',
      badge: '命令',
      title: '打开粘贴板',
      subtitle: '浏览最近剪贴历史与跨设备固定板（快捷键 ⌥⇧V）',
      keywords: ['粘贴板', '剪贴板', 'zhantieban', 'jiantieban', 'clipboard', 'paste', '历史'],
      Icon: ClipboardList,
      execute: () => {
        captureClipboardPasteOrigin(core.getState().focusedWindowId);
        core.setOverlay('clipboard');
      },
    },
    {
      id: 'cmd:settings',
      kind: 'command',
      mode: 'system',
      section: '系统命令',
      badge: '命令',
      title: '系统设置',
      subtitle: '外观、程序坞与窗口、小组件及账户会话配置',
      keywords: ['设置', 'shezhi', 'settings', 'preferences', '偏好', '主题', '程序坞', '分屏'],
      Icon: Settings,
      execute: () => {
        core.setOverlay('none');
        core.setSettingsOpen(true);
      },
    },
    {
      id: 'cmd:launchpad',
      kind: 'command',
      mode: 'system',
      section: '系统命令',
      badge: '命令',
      title: '打开启动台',
      subtitle: '浏览全部已授权业务应用',
      keywords: ['启动台', 'qidongtai', 'launchpad', 'apps', '应用'],
      Icon: LayoutGrid,
      execute: () => core.setOverlay('launchpad'),
    },
    {
      id: 'cmd:mission-control',
      kind: 'command',
      mode: 'system',
      section: '系统命令',
      badge: '命令',
      title: '打开调度中心（Mission Control）',
      subtitle: '总览全部打开与最小化窗口并快速切换',
      keywords: ['调度中心', 'diaoduzhongxin', 'mission', 'control', 'windows', '窗口总览', 'f3'],
      Icon: LayoutGrid,
      execute: () => core.setOverlay('mission-control'),
    },
    {
      id: 'cmd:app-switcher',
      kind: 'command',
      mode: 'system',
      section: '系统命令',
      badge: '命令',
      title: '打开应用切换器',
      subtitle: '快速切换当前已运行窗口（快捷键 Alt+`）',
      keywords: ['应用切换器', 'qiehuan', 'switcher', 'alt', 'windows'],
      Icon: LayoutGrid,
      execute: () => {
        core.setOverlay('none');
        window.dispatchEvent(new CustomEvent('swhi-open-app-switcher'));
      },
    },
    ...viewCommands,
    {
      id: 'cmd:toggle-theme',
      kind: 'command',
      mode: 'system',
      section: '系统命令',
      badge: '命令',
      title: resolvedTheme === 'dark' ? '切换为浅色外观' : '切换为深色外观',
      subtitle: '立即切换系统主题并持久化至用户偏好',
      keywords: ['主题', 'zhuti', 'theme', 'dark', 'light', '深色', '浅色'],
      Icon: resolvedTheme === 'dark' ? Sun : Moon,
      execute: () => {
        workspace.updatePreferences((prev) => ({
          ...prev,
          theme: resolvedTheme === 'dark' ? 'light' : 'dark',
        }));
        core.setOverlay('none');
      },
    },
    {
      id: 'cmd:show-desktop',
      kind: 'command',
      mode: 'system',
      section: '系统命令',
      badge: '命令',
      title: showDesktopState.mode === 'restore' ? '恢复桌面窗口' : '显示桌面',
      subtitle:
        showDesktopState.mode === 'restore'
          ? '恢复刚才显示桌面时批量收起的窗口（快捷键 Alt+D）'
          : '批量收起当前桌面可见窗口，再次触发可原样恢复（快捷键 Alt+D）',
      keywords: ['桌面', 'zhuomian', 'desktop', 'minimize', '最小化', '恢复'],
      Icon: showDesktopState.mode === 'restore' ? Eye : Minimize2,
      execute: () => {
        core.toggleShowDesktop();
        core.setOverlay('none');
      },
    },
    {
      id: 'cmd:refresh-catalog',
      kind: 'command',
      mode: 'system',
      section: '系统命令',
      badge: '命令',
      title: '刷新应用目录',
      subtitle: '向平台服务同步最新授权应用',
      keywords: ['刷新', 'shuaxin', 'refresh', 'catalog', '同步'],
      Icon: RefreshCw,
      execute: () => {
        void workspace.refreshCatalog();
        core.setOverlay('none');
      },
    },
    {
      id: 'cmd:lock',
      kind: 'command',
      mode: 'system',
      section: '系统命令',
      badge: '命令',
      title: '锁定屏幕',
      subtitle: '服务端锁定当前会话，需密码重新解锁',
      keywords: ['锁屏', 'suoping', 'lock', 'privacy'],
      Icon: Lock,
      execute: () => {
        core.setOverlay('none');
        void workspace.lock();
      },
    },
    {
      id: 'cmd:logout',
      kind: 'command',
      mode: 'system',
      section: '系统命令',
      badge: '命令',
      title: '退出登录',
      subtitle: '撤销当前会话并清理本地敏感状态',
      keywords: ['退出', 'tuichu', 'logout', 'signout'],
      Icon: LogOut,
      execute: () => {
        core.setOverlay('none');
        void workspace.logout();
      },
    },
  ];
}
