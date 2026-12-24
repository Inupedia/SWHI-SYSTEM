import React, { useCallback, useEffect, useRef, useState } from 'react';
import { selectFocusedWindow, selectIsSettingsFrontmost } from '@swhi/system-core';
import {
  BrandLogo, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
  Menubar, MenubarContent, MenubarItem, MenubarMenu, MenubarSeparator, MenubarShortcut, MenubarTrigger, UserAvatar,
} from '@swhi/system-ui';
import { ThemeMenubarEmblemBadge, getWallpaperTopTone } from '@swhi/system-ui/desktop-themes';
import {
  AlertCircle, BellAnimatedIcon, CloudOff, LayoutGridAnimatedIcon, LockAnimatedIcon, LogOut, Minimize2,
  RefreshCwAnimatedIcon, SearchAnimatedIcon, SettingsAnimatedIcon, SlidersHorizontalAnimatedIcon, SparklesAnimatedIcon, User,
} from '@swhi/system-ui/icons';
import { SHELL_ANCHOR_IDS, registerShellAnchor } from '@swhi/system-ui/motion';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';

export const MenuBar: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();

  const focusedWin = useSystemSelector(selectFocusedWindow);
  const settingsFrontmost = useSystemSelector(selectIsSettingsFrontmost);
  const activeOverlay = useSystemSelector((s) => s.activeOverlay);
  const catalog = useSystemSelector((s) => s.catalog);
  const openWindowCount = useSystemSelector((s) => Object.keys(s.windows).length);

  const user = useWorkspaceSnapshot((s) => s.session?.user ?? null);
  const unreadCount = useWorkspaceSnapshot((s) => s.unreadCount);
  const online = useWorkspaceSnapshot((s) => s.online);
  const prefSync = useWorkspaceSnapshot((s) => s.preferencesSync);
  const reduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const themeId = useWorkspaceSnapshot((s) => s.preferences.themeId);
  const frameMascotEnabled = useWorkspaceSnapshot((s) => s.preferences.immersion.frameMascotEnabled);
  const highContrast = useWorkspaceSnapshot((s) => s.preferences.accessibility.highContrast);
  const resolvedTheme = useWorkspaceSnapshot((s) => s.resolvedTheme);
  const timezone = useWorkspaceSnapshot((s) => s.session?.timezone ?? 'Asia/Shanghai');
  const menubarTone = getWallpaperTopTone(themeId, resolvedTheme);
  const [menubarValue, setMenubarValue] = useState('');
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifTrigger, setNotifTrigger] = useState<'bell' | 'clock'>('bell');
  const [now, setNow] = useState(() => new Date());
  const barRef = useRef<HTMLElement>(null);
  const menubarPointerOpenRef = useRef(false);
  const userMenuPointerOpenRef = useRef(false);

  const setControlCenterRef = useCallback((el: HTMLButtonElement | null) => {
    registerShellAnchor(SHELL_ANCHOR_IDS.menubarControlCenter, el);
  }, []);
  const setNotificationsRef = useCallback((el: HTMLButtonElement | null) => {
    registerShellAnchor(SHELL_ANCHOR_IDS.menubarNotifications, el);
  }, []);
  const setSpotlightRef = useCallback((el: HTMLButtonElement | null) => {
    registerShellAnchor(SHELL_ANCHOR_IDS.menubarSpotlight, el);
  }, []);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => {
      window.clearInterval(t);
      registerShellAnchor(SHELL_ANCHOR_IDS.menubarControlCenter, null);
      registerShellAnchor(SHELL_ANCHOR_IDS.menubarNotifications, null);
      registerShellAnchor(SHELL_ANCHOR_IDS.menubarSpotlight, null);
    };
  }, []);

  const activeAppName = focusedWin
    ? (catalog[focusedWin.appId]?.manifest.name ?? focusedWin.title)
    : settingsFrontmost
      ? '系统设置'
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
  const clockTime = now.toLocaleTimeString('zh-CN', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const btnClass =
    'swhi-menubar-btn touch-target inline-flex h-full min-w-7 items-center justify-center gap-1.5 rounded-md px-2 text-caption font-medium leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  const hideForLaunchpad = activeOverlay === 'launchpad';

  return (
    <header
      ref={barRef}
      role="banner"
      data-testid="system-menubar"
      data-menubar-tone={menubarTone}
      inert={hideForLaunchpad || undefined}
      className="swhi-menubar-glass fixed left-0 right-0 top-0 z-[var(--z-menubar)] flex h-[28px] items-center justify-between overflow-hidden px-2.5 text-caption leading-none select-none"
      style={{
        transform: hideForLaunchpad ? 'translateY(-100%)' : undefined,
        opacity: hideForLaunchpad ? 0 : 1,
        transition: reduceMotion
          ? undefined
          : 'transform 320ms cubic-bezier(0.2, 0.7, 0.2, 1), opacity 240ms ease, background-color 200ms ease, color 180ms ease',
      }}
    >
      {/* Left: Animate UI Menubar (supports continuous horizontal hover-across switching) */}
      <div className="relative flex h-full min-w-0 flex-1 items-center gap-1">
        <Menubar
          value={menubarValue}
          onValueChange={(next) => {
            setMenubarValue(next);
            if (next) {
              setUserMenuOpen(false);
              if (activeOverlay !== 'none') core.setOverlay('none');
            }
          }}
        >
          <MenubarMenu value="system">
            <MenubarTrigger
              aria-label="InupediaOS 系统菜单"
              className="font-semibold"
              onPointerDown={() => {
                menubarPointerOpenRef.current = true;
              }}
              onKeyDown={() => {
                menubarPointerOpenRef.current = false;
              }}
            >
              {themeId !== 'default' && frameMascotEnabled && !highContrast ? (
                <ThemeMenubarEmblemBadge themeId={themeId} enabled size={15} />
              ) : (
                <BrandLogo className="size-3.5 shrink-0" />
              )}
              <span className="hidden leading-none sm:inline">InupediaOS</span>
            </MenubarTrigger>
            <MenubarContent
              align="start"
              sideOffset={8}
              className="w-56 p-1.5"
              onCloseAutoFocus={(event) => {
                if (menubarPointerOpenRef.current) {
                  event.preventDefault();
                  menubarPointerOpenRef.current = false;
                }
              }}
            >
              <div className="flex items-center gap-2 px-2.5 py-1.5">
                <BrandLogo className="size-4" />
                <div className="min-w-0">
                  <div className="truncate text-control font-semibold text-foreground">InupediaOS</div>
                  <div className="truncate text-caption text-muted-foreground">by Inupedia · SWHI</div>
                </div>
              </div>
              <MenubarSeparator />
              <MenubarItem
                onSelect={() => {
                  setMenubarValue('');
                  core.setSettingsOpen(true);
                }}
              >
                <SettingsAnimatedIcon className="size-3.5" />
                <span>系统设置…</span>
              </MenubarItem>
              <MenubarItem
                onSelect={() => {
                  setMenubarValue('');
                  void workspace.refreshCatalog();
                }}
              >
                <RefreshCwAnimatedIcon className="size-3.5" />
                <span>刷新授权应用目录</span>
              </MenubarItem>
              <MenubarItem
                onSelect={() => {
                  setMenubarValue('');
                  core.minimizeAllWindows();
                }}
              >
                <Minimize2 className="size-3.5" />
                <span>显示桌面</span>
              </MenubarItem>
              <MenubarSeparator />
              <MenubarItem
                onSelect={() => {
                  setMenubarValue('');
                  void workspace.lock();
                }}
              >
                <LockAnimatedIcon className="size-3.5" />
                <span>锁定屏幕</span>
              </MenubarItem>
              <MenubarItem
                className="text-destructive focus:bg-destructive focus:text-destructive-foreground"
                onSelect={() => {
                  setMenubarValue('');
                  void workspace.logout();
                }}
              >
                <LogOut className="size-3.5" />
                <span>退出登录</span>
              </MenubarItem>
            </MenubarContent>
          </MenubarMenu>

          <MenubarMenu value="window">
            <MenubarTrigger
              aria-label="窗口菜单"
              data-testid="menubar-window-menu"
              className="hidden md:inline-flex"
              onPointerDown={() => {
                menubarPointerOpenRef.current = true;
              }}
              onKeyDown={() => {
                menubarPointerOpenRef.current = false;
              }}
            >
              <span>窗口</span>
            </MenubarTrigger>
            <MenubarContent
              align="start"
              sideOffset={8}
              className="w-56 p-1.5"
              onCloseAutoFocus={(event) => {
                if (menubarPointerOpenRef.current) {
                  event.preventDefault();
                  menubarPointerOpenRef.current = false;
                }
              }}
            >
              <MenubarItem
                data-testid="menubar-mission-control-item"
                onSelect={() => {
                  setMenubarValue('');
                  core.toggleOverlay('mission-control');
                }}
              >
                <LayoutGridAnimatedIcon className="size-3.5" />
                <span>调度中心</span>
                <MenubarShortcut>F3</MenubarShortcut>
              </MenubarItem>
              <MenubarItem
                data-testid="menubar-app-switcher-item"
                disabled={openWindowCount === 0}
                onSelect={() => {
                  setMenubarValue('');
                  window.dispatchEvent(new CustomEvent('swhi-open-app-switcher'));
                }}
              >
                <LayoutGridAnimatedIcon className="size-3.5" />
                <span>应用切换器</span>
                <MenubarShortcut>Alt+`</MenubarShortcut>
              </MenubarItem>
              <MenubarSeparator />
              <MenubarItem
                disabled={!focusedWin && !settingsFrontmost}
                onSelect={() => {
                  setMenubarValue('');
                  if (focusedWin) core.minimizeWindow(focusedWin.id);
                  else if (settingsFrontmost) core.setSettingsMinimized(true);
                }}
              >
                <Minimize2 className="size-3.5" />
                <span>最小化当前窗口</span>
                <MenubarShortcut>Ctrl+M</MenubarShortcut>
              </MenubarItem>
              <MenubarItem
                disabled={openWindowCount === 0}
                onSelect={() => {
                  setMenubarValue('');
                  core.minimizeAllWindows();
                }}
              >
                <Minimize2 className="size-3.5" />
                <span>最小化全部窗口</span>
              </MenubarItem>
            </MenubarContent>
          </MenubarMenu>
        </Menubar>

        <span
          className="inline-block min-w-0 max-w-[5.5rem] truncate px-2 font-semibold leading-[22px] sm:max-w-[14rem]"
          data-testid="menubar-active-app"
        >
          {activeAppName}
        </span>

        {(focusedWin || settingsFrontmost) && (
          <button
            type="button"
            aria-label="最小化窗口"
            onClick={() => {
              if (focusedWin) core.minimizeWindow(focusedWin.id);
              else core.setSettingsMinimized(true);
            }}
            className={`${btnClass} shrink-0 opacity-80`}
          >
            <Minimize2 className="size-3.5 md:hidden" aria-hidden="true" />
            <span className="hidden leading-none md:inline">最小化窗口</span>
          </button>
        )}
      </div>

      {/* Right: Real system status indicators only (no fake Wi-Fi/Bluetooth/Battery) */}
      <div className="flex h-full shrink-0 items-center gap-1">
        {!online && (
          <span
            className="inline-flex h-full items-center gap-1 rounded-md bg-warning-soft px-2 text-caption font-medium text-warning"
            aria-label="网络连接已断开"
          >
            <CloudOff className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">离线</span>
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
            className="inline-flex h-full items-center gap-1 rounded-md bg-warning-soft px-2 text-caption font-medium text-warning"
            aria-label={prefSync === 'conflict' ? '配置发生版本冲突，点击拉取服务器最新配置' : '配置未同步，点击重试保存'}
          >
            <AlertCircle className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{prefSync === 'conflict' ? '配置冲突' : '未同步'}</span>
          </button>
        )}

        <button
          type="button"
          aria-label="调度中心"
          aria-expanded={activeOverlay === 'mission-control'}
          aria-controls="mission-control-overlay"
          data-overlay-trigger="mission-control"
          data-testid="menubar-mission-control"
          onClick={() => core.toggleOverlay('mission-control')}
          data-active={activeOverlay === 'mission-control' ? 'true' : undefined}
          className={btnClass}
        >
          <LayoutGridAnimatedIcon className="size-3.5" aria-hidden="true" />
        </button>

        <button
          ref={setSpotlightRef}
          type="button"
          aria-label="全局搜索"
          aria-expanded={activeOverlay === 'spotlight'}
          aria-controls="spotlight-overlay"
          data-overlay-trigger="spotlight"
          onClick={() => core.toggleOverlay('spotlight')}
          data-active={activeOverlay === 'spotlight' ? 'true' : undefined}
          className={btnClass}
        >
          <SearchAnimatedIcon className="size-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          aria-label="系统智能助手（尚未开放）"
          aria-expanded={activeOverlay === 'intelligence'}
          aria-controls="intelligence-panel"
          data-overlay-trigger="intelligence"
          data-testid="menubar-ai-entry"
          onClick={() => core.toggleOverlay('intelligence')}
          data-active={activeOverlay === 'intelligence' ? 'true' : undefined}
          className={`${btnClass} opacity-75 hover:opacity-100`}
        >
          <SparklesAnimatedIcon className="size-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">未开放</span>
        </button>

        <button
          ref={setControlCenterRef}
          type="button"
          aria-label="控制中心"
          aria-expanded={activeOverlay === 'control-center'}
          aria-controls="control-center-panel"
          data-overlay-trigger="control-center"
          data-testid="menubar-control-center"
          onClick={() => core.toggleOverlay('control-center')}
          data-active={activeOverlay === 'control-center' ? 'true' : undefined}
          className={btnClass}
        >
          <SlidersHorizontalAnimatedIcon className="size-3.5" aria-hidden="true" />
        </button>

        <button
          ref={setNotificationsRef}
          type="button"
          aria-label="通知中心"
          aria-expanded={activeOverlay === 'notifications' && notifTrigger === 'bell'}
          aria-controls="notification-center-panel"
          data-overlay-trigger="notifications"
          data-testid="menubar-notifications"
          onClick={() => { setNotifTrigger('bell'); core.toggleOverlay('notifications'); }}
          data-active={activeOverlay === 'notifications' && notifTrigger === 'bell' ? 'true' : undefined}
          className={btnClass}
        >
          <BellAnimatedIcon className="size-3.5" triggerKey={unreadCount > 0 ? unreadCount : undefined} aria-hidden="true" />
          {unreadCount > 0 && (
            <span
              data-testid="menubar-unread-badge"
              className="flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-caption font-semibold text-destructive-foreground"
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
        <button
          type="button"
          aria-label="日期与时间"
          aria-expanded={activeOverlay === 'notifications' && notifTrigger === 'clock'}
          aria-controls="notification-center-panel"
          data-overlay-trigger="notifications"
          data-testid="menubar-clock"
          onClick={() => { setNotifTrigger('clock'); core.toggleOverlay('notifications'); }}
          data-active={activeOverlay === 'notifications' && notifTrigger === 'clock' ? 'true' : undefined}
          className={`${btnClass} tabular`}
        >
          <span className="sm:hidden">{clockTime}</span>
          <span className="hidden sm:inline">{timeString}</span>
        </button>

        <DropdownMenu
          open={userMenuOpen}
          onOpenChange={(open) => {
            setUserMenuOpen(open);
            if (open) {
              setMenubarValue('');
              if (activeOverlay !== 'none') core.setOverlay('none');
            }
          }}
        >
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="用户账户菜单"
              data-testid="menubar-user-menu"
              className={btnClass}
              onPointerDown={() => {
                userMenuPointerOpenRef.current = true;
              }}
              onKeyDown={() => {
                userMenuPointerOpenRef.current = false;
              }}
            >
              {user ? (
                <UserAvatar
                  avatar={user.avatar}
                  displayName={user.displayName}
                  seed={user.id || user.login}
                  size="2xs"
                  decorative
                />
              ) : (
                <User className="size-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="hidden max-w-24 truncate leading-none sm:inline">{user?.displayName ?? '未登录'}</span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            sideOffset={8}
            className="w-56 p-1.5"
            onCloseAutoFocus={(event) => {
              if (userMenuPointerOpenRef.current) {
                event.preventDefault();
                userMenuPointerOpenRef.current = false;
              }
            }}
          >
            <div className="flex items-center gap-2.5 px-2.5 py-1.5">
              {user && (
                <UserAvatar
                  avatar={user.avatar}
                  displayName={user.displayName}
                  seed={user.id || user.login}
                  size="md"
                  decorative
                />
              )}
              <div className="min-w-0">
                <div className="truncate text-control font-semibold">{user?.displayName}</div>
                <div className="truncate text-caption text-muted-foreground">@{user?.enterpriseLogin ?? user?.login}</div>
              </div>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => {
                setUserMenuOpen(false);
                core.setSettingsOpen(true);
              }}
            >
              <SettingsAnimatedIcon className="size-3.5" />
              <span>个人偏好设置</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => {
                setUserMenuOpen(false);
                void workspace.lock();
              }}
            >
              <LockAnimatedIcon className="size-3.5" />
              <span>锁定屏幕</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              className="text-destructive focus:bg-destructive focus:text-destructive-foreground"
              onSelect={() => {
                setUserMenuOpen(false);
                void workspace.logout();
              }}
            >
              <LogOut className="size-3.5" />
              <span>退出登录</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
};
