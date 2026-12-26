import type React from 'react';
import type { SystemCore } from '@swhi/system-core';
import {
  ClipboardList,
  LayoutGrid,
  Lock,
  LogOut,
  Minimize2,
  Moon,
  RefreshCw,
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
}): BuiltinSpotlightCommandItem[] {
  const { core, workspace, resolvedTheme } = input;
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
      subtitle: '外观、壁纸、程序坞与账户会话配置',
      keywords: ['设置', 'shezhi', 'settings', 'preferences', '偏好', '主题', '壁纸'],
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
      title: '显示桌面',
      subtitle: '最小化全部已打开窗口',
      keywords: ['桌面', 'zhuomian', 'desktop', 'minimize', '最小化'],
      Icon: Minimize2,
      execute: () => {
        core.minimizeAllWindows();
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
