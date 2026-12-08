import React, { useEffect, useRef, useState } from 'react';
import { selectFocusedWindow } from '@swhi/system-core';
import { BrandLogo } from '@swhi/system-ui';
import {
  AlertCircle,
  Bell,
  CloudOff,
  Lock,
  LogOut,
  Minimize2,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  User,
} from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';

export const MenuBar: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();

  const focusedWin = useSystemSelector(selectFocusedWindow);
  const activeOverlay = useSystemSelector((s) => s.activeOverlay);
  const catalog = useSystemSelector((s) => s.catalog);

  const user = useWorkspaceSnapshot((s) => s.session?.user ?? null);
  const unreadCount = useWorkspaceSnapshot((s) => s.unreadCount);
  const online = useWorkspaceSnapshot((s) => s.online);
  const prefSync = useWorkspaceSnapshot((s) => s.preferencesSync);
  const reduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const timezone = useWorkspaceSnapshot((s) => s.session?.timezone ?? 'Asia/Shanghai');

  const [openMenu, setOpenMenu] = useState<'system' | 'user' | null>(null);
  const [now, setNow] = useState(() => new Date());
  const barRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!openMenu) return;
    const onDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  const activeAppName = focusedWin
    ? (catalog[focusedWin.appId]?.manifest.name ?? focusedWin.title)
    : '桌面';

  const timeString = now.toLocaleString('zh-CN', {
    timeZone: timezone,
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const btnClass =
    'inline-flex h-[22px] items-center justify-center gap-1.5 rounded-md px-2 text-[12px] font-medium leading-none transition-colors hover:bg-black/15 dark:hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  const hideForLaunchpad = activeOverlay === 'launchpad';

  return (
    <header
      ref={barRef}
      role="banner"
      className="swhi-menubar-glass fixed left-0 right-0 top-0 z-[500] flex h-[28px] items-center justify-between px-2.5 text-[12px] leading-none select-none"
      style={{
        color: 'var(--swhi-menubar-fg)',
        borderBottom: '1px solid var(--swhi-glass-outline)',
        transform: hideForLaunchpad ? 'translateY(-100%)' : undefined,
        opacity: hideForLaunchpad ? 0 : 1,
        transition: reduceMotion
          ? undefined
          : 'transform 320ms cubic-bezier(0.2, 0.7, 0.2, 1), opacity 240ms ease',
      }}
    >
      {/* Left: System Brand Menu + Active App */}
      <div className="relative flex h-full items-center gap-1">
        <div className="relative flex h-full items-center">
          <button
            type="button"
            aria-label="InupediaOS 系统菜单"
            aria-expanded={openMenu === 'system'}
            onClick={() => setOpenMenu((m) => (m === 'system' ? null : 'system'))}
            className={`${btnClass} font-semibold`}
          >
            <BrandLogo className="h-3.5 w-3.5 shrink-0" />
            <span className="leading-none">InupediaOS</span>
          </button>

          {openMenu === 'system' && (
            <div
              role="menu"
              className="swhi-glass-strong fixed left-2.5 top-8 z-[680] w-56 rounded-xl p-1.5 text-xs text-foreground shadow-2xl"
            >
              <div className="flex items-center gap-2 px-2.5 py-1.5">
                <BrandLogo className="h-4 w-4" />
                <div className="min-w-0">
                  <div className="truncate font-semibold text-foreground">InupediaOS</div>
                  <div className="truncate text-[10px] text-muted-foreground">by Inupedia · SWHI</div>
                </div>
              </div>
              <div className="my-1 h-px bg-border" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  core.setSettingsOpen(true);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-primary hover:text-primary-foreground"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>系统设置…</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  void workspace.refreshCatalog();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-primary hover:text-primary-foreground"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>刷新授权应用目录</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  core.minimizeAllWindows();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-primary hover:text-primary-foreground"
              >
                <Minimize2 className="h-3.5 w-3.5" />
                <span>显示桌面（最小化全部）</span>
              </button>
              <div className="my-1 h-px bg-border" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  void workspace.lock();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-primary hover:text-primary-foreground"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>锁定屏幕</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  void workspace.logout();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-destructive hover:bg-destructive hover:text-destructive-foreground"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>退出登录</span>
              </button>
            </div>
          )}
        </div>

        <span
          className="inline-flex h-[22px] items-center px-2 font-semibold leading-none"
          data-testid="menubar-active-app"
        >
          {activeAppName}
        </span>

        {focusedWin && (
          <button
            type="button"
            onClick={() => core.minimizeWindow(focusedWin.id)}
            className={`${btnClass} opacity-80`}
          >
            <span className="leading-none">最小化窗口</span>
          </button>
        )}
      </div>

      {/* Right: Real system status indicators only (no fake Wi-Fi/Bluetooth/Battery) */}
      <div className="flex h-full items-center gap-1">
        {!online && (
          <span
            className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-2 py-0.5 text-[11px] font-medium text-amber-300"
            title="网络连接已断开"
          >
            <CloudOff className="h-3 w-3" />
            离线
          </span>
        )}

        {(prefSync === 'unsynced' || prefSync === 'conflict') && (
          <button
            type="button"
            data-testid="pref-sync-status"
            onClick={() =>
              prefSync === 'conflict'
                ? void workspace.reloadPreferencesFromServer()
                : void workspace.flushPreferences()
            }
            className="inline-flex items-center gap-1 rounded-md bg-amber-500/25 px-2 py-0.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/35"
            title={
              prefSync === 'conflict'
                ? '配置发生版本冲突，点击拉取服务器最新配置'
                : '配置未同步，点击重试保存'
            }
          >
            <AlertCircle className="h-3 w-3" />
            <span>{prefSync === 'conflict' ? '配置冲突·重载' : '未同步·重试'}</span>
          </button>
        )}

        <button
          type="button"
          aria-label="全局搜索 Spotlight (Ctrl+K)"
          title="Spotlight 搜索 (Ctrl/⌘ + K)"
          onClick={() => core.toggleOverlay('spotlight')}
          className={`${btnClass} ${activeOverlay === 'spotlight' ? 'bg-black/20 dark:bg-white/20' : ''}`}
        >
          <Search className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        {/* System-level AI Entry (NOT in App Registry, plan.md §1.2, §8.1, T20) */}
        <button
          type="button"
          aria-label="系统智能助手（尚未开放）"
          title="SWHI 智能助手（尚未开放）"
          data-testid="menubar-ai-entry"
          onClick={() => core.toggleOverlay('intelligence')}
          className={`${btnClass} ${activeOverlay === 'intelligence' ? 'bg-primary/25 text-primary' : ''}`}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">AI</span>
        </button>

        <button
          type="button"
          aria-label="控制中心"
          title="控制中心"
          data-testid="menubar-control-center"
          onClick={() => core.toggleOverlay('control-center')}
          className={`${btnClass} ${activeOverlay === 'control-center' ? 'bg-black/20 dark:bg-white/20' : ''}`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          aria-label="通知中心"
          title="通知中心"
          data-testid="menubar-notifications"
          onClick={() => core.toggleOverlay('notifications')}
          className={`${btnClass} relative ${activeOverlay === 'notifications' ? 'bg-black/20 dark:bg-white/20' : ''}`}
        >
          <Bell className="h-3.5 w-3.5" aria-hidden="true" />
          {unreadCount > 0 && (
            <span
              data-testid="menubar-unread-badge"
              className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white"
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
          <span className="ml-0.5 tabular-nums">{timeString}</span>
        </button>

        {/* User Menu */}
        <div className="relative flex h-full items-center">
          <button
            type="button"
            aria-label="用户账户菜单"
            data-testid="menubar-user-menu"
            onClick={() => setOpenMenu((m) => (m === 'user' ? null : 'user'))}
            className={btnClass}
          >
            <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="max-w-[96px] truncate leading-none">{user?.displayName ?? '未登录'}</span>
          </button>

          {openMenu === 'user' && (
            <div
              role="menu"
              className="swhi-glass-strong fixed right-2.5 top-8 z-[680] w-52 rounded-xl p-1.5 text-xs text-foreground shadow-2xl"
            >
              <div className="px-2.5 py-1.5">
                <div className="font-semibold">{user?.displayName}</div>
                <div className="text-[11px] text-muted-foreground">@{user?.login}</div>
              </div>
              <div className="my-1 h-px bg-border" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  core.setSettingsOpen(true);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-primary hover:text-primary-foreground"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>个人偏好设置</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  void workspace.lock();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-primary hover:text-primary-foreground"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>锁定屏幕</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  void workspace.logout();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-destructive hover:bg-destructive hover:text-destructive-foreground"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>退出登录</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
