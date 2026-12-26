import React from 'react';
import type { WindowInstance, WindowSnapZone, WorkArea } from '@swhi/system-contracts';
import {
  canSnapToZone,
  type FocusWindowUiAction,
  type ShowDesktopUiAction,
  type SystemCore,
} from '@swhi/system-core';
import {
  MenubarContent,
  MenubarItem,
  MenubarMenu,
  MenubarSeparator,
  MenubarShortcut,
  MenubarTrigger,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@swhi/system-ui';
import {
  Columns2,
  Eye,
  EyeOff,
  LayoutGridAnimatedIcon,
  Maximize2,
  Minimize2,
  RotateCcw,
} from '@swhi/system-ui/icons';

interface SnapPresetMeta {
  zone: WindowSnapZone;
  label: string;
  rect: { x: number; y: number; w: number; h: number };
}

const SNAP_PRESETS: readonly SnapPresetMeta[] = [
  { zone: 'left', label: '贴靠左半屏', rect: { x: 1.5, y: 1.5, w: 6, h: 9 } },
  { zone: 'right', label: '贴靠右半屏', rect: { x: 8.5, y: 1.5, w: 6, h: 9 } },
  { zone: 'top', label: '贴靠上半屏', rect: { x: 1.5, y: 1.5, w: 13, h: 4 } },
  { zone: 'bottom', label: '贴靠下半屏', rect: { x: 1.5, y: 6.5, w: 13, h: 4 } },
  { zone: 'top-left', label: '贴靠左上角', rect: { x: 1.5, y: 1.5, w: 6, h: 4 } },
  { zone: 'top-right', label: '贴靠右上角', rect: { x: 8.5, y: 1.5, w: 6, h: 4 } },
  { zone: 'bottom-left', label: '贴靠左下角', rect: { x: 1.5, y: 6.5, w: 6, h: 4 } },
  { zone: 'bottom-right', label: '贴靠右下角', rect: { x: 8.5, y: 6.5, w: 6, h: 4 } },
];

function SnapZoneGlyph({ rect }: { rect: SnapPresetMeta['rect'] }) {
  return (
    <svg
      viewBox="0 0 16 12"
      className="size-4 shrink-0"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="0.75"
        y="0.75"
        width="14.5"
        height="10.5"
        rx="2"
        stroke="currentColor"
        strokeOpacity="0.45"
        strokeWidth="1.2"
      />
      <rect
        x={rect.x}
        y={rect.y}
        width={rect.w}
        height={rect.h}
        rx="1.1"
        fill="currentColor"
      />
    </svg>
  );
}

export interface ViewMenuProps {
  core: SystemCore;
  onCloseMenu: () => void;
  pointerOpenRef: React.MutableRefObject<boolean>;
  openWindowCount: number;
  visibleWindowCount: number;
  resizableVisibleCount: number;
  workArea: WorkArea;
  focusedWin: WindowInstance | null;
  settingsFrontmost: boolean;
  showDesktopAction: ShowDesktopUiAction;
  focusWindowAction: FocusWindowUiAction;
}

export const ViewMenu: React.FC<ViewMenuProps> = ({
  core,
  onCloseMenu,
  pointerOpenRef,
  openWindowCount,
  visibleWindowCount,
  resizableVisibleCount,
  workArea,
  focusedWin,
  settingsFrontmost,
  showDesktopAction,
  focusWindowAction,
}) => {
  const canSnapFocused = Boolean(focusedWin && focusedWin.resizable);
  const canTileTwo =
    resizableVisibleCount >= 2 &&
    canSnapToZone('left', workArea) &&
    canSnapToZone('right', workArea);

  return (
    <MenubarMenu value="window">
      <MenubarTrigger
        aria-label="视图菜单"
        data-testid="menubar-window-menu"
        className="hidden md:inline-flex"
        onPointerDown={() => {
          pointerOpenRef.current = true;
        }}
        onKeyDown={() => {
          pointerOpenRef.current = false;
        }}
      >
        <span>视图</span>
      </MenubarTrigger>
      <MenubarContent
        align="start"
        sideOffset={8}
        className="w-64 p-1.5"
        onCloseAutoFocus={(event) => {
          if (pointerOpenRef.current) {
            event.preventDefault();
            pointerOpenRef.current = false;
          }
        }}
      >
        <MenubarItem
          data-testid="menubar-mission-control-item"
          onSelect={() => {
            onCloseMenu();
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
            onCloseMenu();
            window.dispatchEvent(new CustomEvent('swhi-open-app-switcher'));
          }}
        >
          <LayoutGridAnimatedIcon className="size-3.5" />
          <span>应用切换器</span>
          <MenubarShortcut>Alt+`</MenubarShortcut>
        </MenubarItem>
        <MenubarItem
          data-testid="menubar-show-desktop-item"
          disabled={showDesktopAction === 'disabled'}
          onSelect={() => {
            onCloseMenu();
            core.toggleShowDesktop();
          }}
        >
          {showDesktopAction === 'restore' ? (
            <Eye className="size-3.5" />
          ) : (
            <Minimize2 className="size-3.5" />
          )}
          <span>{showDesktopAction === 'restore' ? '恢复桌面窗口' : '显示桌面'}</span>
          <MenubarShortcut>Alt+D</MenubarShortcut>
        </MenubarItem>
        <MenubarItem
          data-testid="menubar-focus-window-item"
          disabled={focusWindowAction === 'disabled'}
          onSelect={() => {
            onCloseMenu();
            core.toggleFocusCurrentWindow();
          }}
        >
          {focusWindowAction === 'restore-others' ? (
            <Eye className="size-3.5" />
          ) : (
            <EyeOff className="size-3.5" />
          )}
          <span>
            {focusWindowAction === 'restore-others' ? '恢复其他窗口' : '收起其他窗口'}
          </span>
          <MenubarShortcut>⌃⌥H</MenubarShortcut>
        </MenubarItem>

        <MenubarSeparator />

        <TooltipProvider delayDuration={200}>
          <div
            role="group"
            aria-label="当前窗口快速分屏"
            className="grid grid-cols-4 gap-1 px-1.5 py-1"
          >
            {SNAP_PRESETS.map((preset) => {
              const allowed = canSnapFocused && canSnapToZone(preset.zone, workArea);
              const active =
                focusedWin?.mode === 'normal' && focusedWin.snapZone === preset.zone;
              return (
                <Tooltip key={preset.zone}>
                  <TooltipTrigger asChild>
                    <MenubarItem
                      aria-label={active ? `${preset.label}（当前已应用）` : preset.label}
                      data-testid={`menubar-snap-${preset.zone}`}
                      data-active={active ? 'true' : undefined}
                      disabled={!allowed}
                      onSelect={() => {
                        if (!focusedWin || !allowed) return;
                        onCloseMenu();
                        core.snapWindow(focusedWin.id, preset.zone);
                      }}
                      className={`touch-target h-8 justify-center rounded-md px-0 py-0 [&_svg]:size-4 ${
                        active
                          ? 'bg-primary/15 text-primary ring-1 ring-primary/40 focus:bg-primary/20 focus:text-primary'
                          : 'text-foreground/80'
                      }`}
                    >
                      <SnapZoneGlyph rect={preset.rect} />
                    </MenubarItem>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">{preset.label}</TooltipContent>
                </Tooltip>
              );
            })}
          </div>
        </TooltipProvider>

        <MenubarItem
          data-testid="menubar-maximize-item"
          disabled={!focusedWin || !focusedWin.maximizable}
          onSelect={() => {
            if (!focusedWin) return;
            onCloseMenu();
            core.maximizeWindow(focusedWin.id);
          }}
        >
          <Maximize2 className="size-3.5" />
          <span>{focusedWin?.mode === 'maximized' ? '还原窗口尺寸' : '最大化当前窗口'}</span>
          <MenubarShortcut>⌃⌥F</MenubarShortcut>
        </MenubarItem>
        <MenubarItem
          data-testid="menubar-center-window-item"
          disabled={!focusedWin}
          onSelect={() => {
            if (!focusedWin) return;
            onCloseMenu();
            core.centerWindow(focusedWin.id);
          }}
        >
          <RotateCcw className="size-3.5" />
          <span>居中默认尺寸</span>
        </MenubarItem>

        <MenubarSeparator />

        <MenubarItem
          data-testid="menubar-tile-two-item"
          disabled={!canTileTwo}
          onSelect={() => {
            onCloseMenu();
            core.tileTwoWindows();
          }}
        >
          <Columns2 className="size-3.5" />
          <span>双窗左右并排</span>
        </MenubarItem>
        <MenubarItem
          disabled={!focusedWin && !settingsFrontmost}
          onSelect={() => {
            onCloseMenu();
            if (focusedWin) core.minimizeWindow(focusedWin.id);
            else if (settingsFrontmost) core.setSettingsMinimized(true);
          }}
        >
          <Minimize2 className="size-3.5" />
          <span>最小化当前窗口</span>
          <MenubarShortcut>Ctrl+M</MenubarShortcut>
        </MenubarItem>
        <MenubarItem
          disabled={visibleWindowCount === 0}
          onSelect={() => {
            onCloseMenu();
            core.minimizeAllWindows();
          }}
        >
          <Minimize2 className="size-3.5" />
          <span>最小化全部窗口</span>
        </MenubarItem>
      </MenubarContent>
    </MenubarMenu>
  );
};
