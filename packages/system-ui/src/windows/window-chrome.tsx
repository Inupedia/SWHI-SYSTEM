import * as React from 'react';
import { BadgeCheck, Maximize2, Minus, X } from 'lucide-react';
import { useActiveThemeMeta } from '../hooks/useActiveThemeMeta';
import { getThemeVisualPack } from '../themes/registry';
import { cn } from '../lib/cn';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';

export type WindowResizeDirection = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export interface WindowControlsProps {
  title: string;
  focused?: boolean;
  maximized?: boolean;
  maximizable?: boolean;
  closeLabel?: string;
  minimizeLabel?: string;
  maximizeLabel?: string;
  restoreLabel?: string;
  closeTestId?: string;
  minimizeTestId?: string;
  maximizeTestId?: string;
  onClose?: () => void;
  onMinimize?: () => void;
  onMaximize?: () => void;
}

const RESIZE_HANDLES: Array<{ dir: WindowResizeDirection; className: string }> = [
  { dir: 'n', className: 'absolute -top-1.5 left-2 right-2 z-30 h-2 cursor-ns-resize' },
  { dir: 's', className: 'absolute -bottom-1.5 left-2 right-2 z-30 h-2 cursor-ns-resize' },
  { dir: 'w', className: 'absolute bottom-2 -left-1.5 top-2 z-30 w-2 cursor-ew-resize' },
  { dir: 'e', className: 'absolute bottom-2 -right-1.5 top-2 z-30 w-2 cursor-ew-resize' },
  { dir: 'nw', className: 'absolute -left-1.5 -top-1.5 z-40 h-3.5 w-3.5 cursor-nwse-resize' },
  { dir: 'ne', className: 'absolute -right-1.5 -top-1.5 z-40 h-3.5 w-3.5 cursor-nesw-resize' },
  { dir: 'sw', className: 'absolute -bottom-1.5 -left-1.5 z-40 h-3.5 w-3.5 cursor-nesw-resize' },
  { dir: 'se', className: 'absolute -bottom-1.5 -right-1.5 z-40 h-3.5 w-3.5 cursor-nwse-resize' },
];

function TrafficButton({
  label,
  testId,
  kind,
  focused,
  color,
  disabled,
  glyph,
  themedSkin,
  onClick,
}: {
  label: string;
  testId?: string;
  kind: 'close' | 'minimize' | 'maximize';
  focused: boolean;
  color: string;
  disabled?: boolean;
  glyph: React.ReactNode;
  themedSkin?: React.FC<{ kind: 'close' | 'minimize' | 'maximize'; focused: boolean }> | null;
  onClick?: () => void;
}) {
  const ThemedLight = themedSkin;
  return (
    <button
      type="button"
      aria-label={label}
      data-testid={testId}
      disabled={disabled}
      onClick={onClick}
      className="touch-target relative flex size-7 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
    >
      {ThemedLight ? (
        <span
          aria-hidden="true"
          className="flex size-3.5 items-center justify-center transition-transform duration-150 group-hover/lights:scale-115"
        >
          <ThemedLight kind={kind} focused={focused} />
        </span>
      ) : (
        <span
          aria-hidden="true"
          className="size-3 rounded-full transition-transform duration-150 group-hover/lights:scale-110"
          style={{ background: color }}
        />
      )}
      <span className="swhi-traffic-glyph pointer-events-none absolute inset-0 flex items-center justify-center">
        {glyph}
      </span>
    </button>
  );
}

/** Shared traffic-light controls. Lifecycle stays in the shell; this is only the control surface. */
export function WindowControls({
  title,
  focused = true,
  maximized = false,
  maximizable = true,
  closeLabel,
  minimizeLabel,
  maximizeLabel,
  restoreLabel,
  closeTestId,
  minimizeTestId,
  maximizeTestId,
  onClose,
  onMinimize,
  onMaximize,
}: WindowControlsProps) {
  const inactive = 'var(--swhi-traffic-inactive)';
  const domTheme = useActiveThemeMeta();
  const themedLight =
    domTheme.frameMascotEnabled && !domTheme.highContrast
      ? getThemeVisualPack(domTheme.themeId).TrafficLight
      : null;

  return (
    <div
      className="group/lights z-10 flex shrink-0 items-center gap-1"
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <TrafficButton
        label={closeLabel ?? `关闭 ${title}`}
        testId={closeTestId}
        kind="close"
        focused={focused}
        color={focused ? 'var(--swhi-traffic-red)' : inactive}
        glyph={<X className="size-2" strokeWidth={2.5} />}
        themedSkin={themedLight}
        onClick={onClose}
      />
      <TrafficButton
        label={minimizeLabel ?? `最小化 ${title}`}
        testId={minimizeTestId}
        kind="minimize"
        focused={focused}
        color={focused ? 'var(--swhi-traffic-yellow)' : inactive}
        glyph={<Minus className="size-2" strokeWidth={2.5} />}
        themedSkin={themedLight}
        onClick={onMinimize}
      />
      <TrafficButton
        label={maximized ? (restoreLabel ?? `还原 ${title}`) : (maximizeLabel ?? `最大化 ${title}`)}
        testId={maximizeTestId}
        kind="maximize"
        focused={focused}
        disabled={!maximizable}
        color={focused ? 'var(--swhi-traffic-green)' : inactive}
        glyph={<Maximize2 className="size-2" strokeWidth={2.5} />}
        themedSkin={themedLight}
        onClick={onMaximize}
      />
    </div>
  );
}

export interface WindowTitlebarProps extends WindowControlsProps {
  dirty?: boolean;
  official?: boolean;
  titlebarTestId?: string;
  titleTestId?: string;
  officialTestId?: string;
  onPointerDown?: React.PointerEventHandler<HTMLDivElement>;
  onDoubleClick?: () => void;
  trailing?: React.ReactNode;
}

export function WindowTitlebar({
  title,
  dirty = false,
  official = false,
  titlebarTestId,
  titleTestId,
  officialTestId,
  onPointerDown,
  onDoubleClick,
  trailing,
  ...controls
}: WindowTitlebarProps) {
  const focused = controls.focused ?? true;
  return (
    <div
      data-slot="window-titlebar"
      data-testid={titlebarTestId}
      data-focused={String(focused)}
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
      className="swhi-titlebar-glass relative grid h-10 shrink-0 cursor-move grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 overflow-hidden rounded-t-[calc(var(--swhi-radius-window,16px)-1px)] border-b border-border/80 px-3 select-none"
    >
      <WindowControls title={title} {...controls} />
      <div
        data-slot="window-title"
        data-testid={titleTestId}
        className={cn(
          'pointer-events-none min-w-0 truncate text-center text-supporting font-semibold transition-opacity duration-150',
          focused ? 'text-foreground opacity-100' : 'text-muted-foreground opacity-75'
        )}
      >
        {dirty ? '● ' : ''}
        {title}
      </div>
      {trailing ? (
        <div
          className="z-10 flex shrink-0 items-center"
          onPointerDown={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
        >
          {trailing}
        </div>
      ) : official ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              data-testid={officialTestId}
              onPointerDown={(event) => event.stopPropagation()}
              onDoubleClick={(event) => event.stopPropagation()}
              className="z-10 inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-2 text-caption font-medium leading-none text-primary"
            >
              <BadgeCheck className="size-3 shrink-0" aria-hidden="true" />
              <span>官方</span>
            </span>
          </TooltipTrigger>
          <TooltipContent>InupediaOS · SWHI 官方应用</TooltipContent>
        </Tooltip>
      ) : (
        <div className="w-[5.75rem]" aria-hidden="true" />
      )}
    </div>
  );
}

export function WindowResizeHandles({
  onResizeStart,
}: {
  onResizeStart: (direction: WindowResizeDirection, event: React.PointerEvent<HTMLDivElement>) => void;
}) {
  return (
    <>
      {RESIZE_HANDLES.map((handle) => (
        <div
          key={handle.dir}
          onPointerDown={(event) => onResizeStart(handle.dir, event)}
          className={handle.className}
        />
      ))}
    </>
  );
}

export function windowSurfaceClassName(className?: string): string {
  // Keep `overflow-hidden` OFF the outer rounded container so WebKit/Safari does not turn it
  // into a Backdrop Root mask that disables `backdrop-filter` on child Titlebar & Sidebar chrome.
  return cn('swhi-window-glass flex h-full w-full flex-col rounded-[var(--swhi-radius-window,16px)]', className);
}

export interface WindowSurfaceStyleOptions {
  /** Active Dock minimize/restore flight; drops the hairline rim that reads as a white edge. */
  transition?: 'minimize' | 'restore' | null;
  /** Genie clips the whole surface, so it carries no outer shadow while in flight. */
  effect?: 'scale' | 'genie';
}

export function windowSurfaceStyle(
  focused: boolean,
  options: WindowSurfaceStyleOptions = {}
): React.CSSProperties {
  if (options.transition) {
    return {
      border: '1px solid transparent',
      boxShadow:
        options.effect === 'genie' ? 'none' : '0 18px 40px -14px rgba(0, 0, 0, 0.34)',
    };
  }
  return {
    border: focused ? '1px solid var(--swhi-glass-border)' : '1px solid var(--swhi-glass-outline)',
    boxShadow: focused
      ? 'var(--swhi-window-shadow)'
      : 'var(--swhi-window-shadow-inactive)',
  };
}
