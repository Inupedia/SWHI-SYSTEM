import React, { useRef } from 'react';
import {
  selectFocusWindowUiAction,
  selectShowDesktopUiAction,
  selectVisibleWindows,
  type OverlayKind,
  type SystemCore,
} from '@swhi/system-core';
import type { ThemeId, WindowInstance } from '@swhi/system-contracts';
import {
  BrandLogo,
  Menubar,
  MenubarContent,
  MenubarItem,
  MenubarMenu,
  MenubarSeparator,
  MenubarShortcut,
  MenubarTrigger,
} from '@swhi/system-ui';
import { ThemeMenubarEmblemBadge } from '@swhi/system-ui/desktop-themes';
import {
  ClipboardList,
  Eye,
  LockAnimatedIcon,
  LogOut,
  Minimize2,
  RefreshCwAnimatedIcon,
  SettingsAnimatedIcon,
} from '@swhi/system-ui/icons';
import { useSystemSelector } from '../bindings/useSystemCore';
import { captureClipboardPasteOrigin } from '../clipboard/clipboard-target-registry';
import type { WorkspaceController } from '../services/workspace-controller';
import { ViewMenu } from './ViewMenu';

export interface MenuBarSystemMenusProps {
  core: SystemCore;
  workspace: WorkspaceController;
  menubarValue: string;
  onMenubarValueChange: (next: string) => void;
  themeId: ThemeId;
  frameMascotEnabled: boolean;
  highContrast: boolean;
  openWindowCount: number;
  focusedWin: WindowInstance | null;
  settingsFrontmost: boolean;
  activeOverlay: OverlayKind;
}

export const MenuBarSystemMenus: React.FC<MenuBarSystemMenusProps> = ({
  core,
  workspace,
  menubarValue,
  onMenubarValueChange,
  themeId,
  frameMascotEnabled,
  highContrast,
  openWindowCount,
  focusedWin,
  settingsFrontmost,
  activeOverlay,
}) => {
  const pointerOpenRef = useRef(false);
  const workArea = useSystemSelector((s) => s.workArea);
  const showDesktopAction = useSystemSelector(selectShowDesktopUiAction);
  const focusWindowAction = useSystemSelector(selectFocusWindowUiAction);
  const visibleWindowCount = useSystemSelector(
    (s) => selectVisibleWindows(s).length + (s.settingsOpen && !s.settingsMinimized ? 1 : 0)
  );
  const resizableVisibleCount = useSystemSelector(
    (s) => selectVisibleWindows(s).filter((w) => w.resizable).length
  );

  return (
    <Menubar value={menubarValue} onValueChange={onMenubarValueChange}>
      <MenubarMenu value="system">
        <MenubarTrigger
          aria-label="InupediaOS 系统菜单"
          className="font-semibold"
          onPointerDown={() => {
            pointerOpenRef.current = true;
          }}
          onKeyDown={() => {
            pointerOpenRef.current = false;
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
            if (pointerOpenRef.current) {
              event.preventDefault();
              pointerOpenRef.current = false;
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
              onMenubarValueChange('');
              core.setSettingsOpen(true);
            }}
          >
            <SettingsAnimatedIcon className="size-3.5" />
            <span>系统设置…</span>
          </MenubarItem>
          <MenubarItem
            data-testid="menubar-clipboard-menu-item"
            onSelect={() => {
              onMenubarValueChange('');
              if (activeOverlay === 'clipboard') {
                core.setOverlay('none');
              } else {
                captureClipboardPasteOrigin(focusedWin?.id ?? null);
                core.setOverlay('clipboard');
              }
            }}
          >
            <ClipboardList className="size-3.5" />
            <span>粘贴板</span>
            <MenubarShortcut>⌥⇧V</MenubarShortcut>
          </MenubarItem>
          <MenubarItem
            onSelect={() => {
              onMenubarValueChange('');
              void workspace.refreshCatalog();
            }}
          >
            <RefreshCwAnimatedIcon className="size-3.5" />
            <span>刷新授权应用目录</span>
          </MenubarItem>
          <MenubarItem
            disabled={showDesktopAction === 'disabled'}
            onSelect={() => {
              onMenubarValueChange('');
              core.toggleShowDesktop();
            }}
          >
            {showDesktopAction === 'restore' ? (
              <Eye className="size-3.5" />
            ) : (
              <Minimize2 className="size-3.5" />
            )}
            <span>{showDesktopAction === 'restore' ? '恢复桌面窗口' : '显示桌面'}</span>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem
            onSelect={() => {
              onMenubarValueChange('');
              void workspace.lock();
            }}
          >
            <LockAnimatedIcon className="size-3.5" />
            <span>锁定屏幕</span>
          </MenubarItem>
          <MenubarItem
            className="text-destructive focus:bg-destructive focus:text-destructive-foreground"
            onSelect={() => {
              onMenubarValueChange('');
              void workspace.logout();
            }}
          >
            <LogOut className="size-3.5" />
            <span>退出登录</span>
          </MenubarItem>
        </MenubarContent>
      </MenubarMenu>

      <ViewMenu
        core={core}
        onCloseMenu={() => onMenubarValueChange('')}
        pointerOpenRef={pointerOpenRef}
        openWindowCount={openWindowCount}
        visibleWindowCount={visibleWindowCount}
        resizableVisibleCount={resizableVisibleCount}
        workArea={workArea}
        focusedWin={focusedWin}
        settingsFrontmost={settingsFrontmost}
        showDesktopAction={showDesktopAction}
        focusWindowAction={focusWindowAction}
      />
    </Menubar>
  );
};
