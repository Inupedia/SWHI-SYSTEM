import React from 'react';
import type { WidgetDefinition, WidgetSize } from '@swhi/system-contracts';
import {
  Button,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  WIDGET_SIZE_META,
} from '@swhi/system-ui';
import { Check, LayoutGrid, Minus, RefreshCw, SlidersHorizontal, Trash2 } from '@swhi/system-ui/icons';

export interface WidgetEditRemoveBadgeProps {
  widgetId: string;
  title: string;
  onRemove: () => void;
}

/**
 * Explicit Edit-Mode top-LEFT `−` badge (`-left-2 -top-2`), physically isolated from the
 * top-right `WidgetHeaderAction` (`↗` open app) and absent during normal desktop usage.
 */
export const WidgetEditRemoveBadge: React.FC<WidgetEditRemoveBadgeProps> = ({
  widgetId,
  title,
  onRemove,
}) => (
  <Button
    type="button"
    variant="secondary"
    size="icon-xs"
    data-widget-remove-badge=""
    data-testid={`widget-remove-${widgetId}`}
    aria-label={`移除 ${title}`}
    tooltip={`移除 ${title}`}
    onClick={(e) => {
      e.stopPropagation();
      onRemove();
    }}
    className="absolute -left-2 -top-2 z-20 size-6 rounded-full border border-border bg-card/95 p-0 text-foreground shadow-float hover:bg-destructive hover:text-destructive-foreground"
  >
    <Minus className="size-3.5" strokeWidth={2.5} aria-hidden="true" />
  </Button>
);

export interface WidgetEditModeBannerProps {
  onDone: () => void;
  onOpenGallery: () => void;
}

export const WidgetEditModeBanner: React.FC<WidgetEditModeBannerProps> = ({
  onDone,
  onOpenGallery,
}) => (
  <div
    role="region"
    aria-label="桌面小组件编辑工具栏"
    data-testid="widget-edit-mode-bar"
    className="swhi-glass-regular pointer-events-auto fixed left-1/2 top-10 z-[var(--z-widget-drop)] flex -translate-x-1/2 items-center gap-2.5 rounded-full px-3.5 py-1.5 text-supporting text-foreground shadow-float"
  >
    <span className="font-medium">正在编辑桌面小组件</span>
    <Button type="button" variant="outline" size="xs" onClick={onOpenGallery}>
      添加小组件
    </Button>
    <Button type="button" size="xs" data-testid="widget-edit-done" onClick={onDone}>
      <Check className="size-3.5" aria-hidden="true" />
      完成
    </Button>
  </div>
);

export interface WidgetCardContextMenuProps {
  instanceId: string;
  definition: WidgetDefinition;
  size: WidgetSize;
  allowedOrdered: readonly WidgetSize[];
  canConfigure: boolean;
  editMode: boolean;
  onToggleEditMode: () => void;
  onResize: (next: WidgetSize) => void;
  onConfigure: () => void;
  onRefresh: () => void;
  onRemove: () => void;
}

export const WidgetCardContextMenu: React.FC<WidgetCardContextMenuProps> = ({
  instanceId,
  definition,
  size,
  allowedOrdered,
  canConfigure,
  editMode,
  onToggleEditMode,
  onResize,
  onConfigure,
  onRefresh,
  onRemove,
}) => (
  <ContextMenuContent data-testid={`widget-context-menu-${instanceId}`} className="w-48">
    <ContextMenuLabel className="truncate">{definition.title}</ContextMenuLabel>

    <ContextMenuSeparator />
    <ContextMenuItem
      data-testid={`widget-ctx-edit-mode-${instanceId}`}
      onSelect={onToggleEditMode}
    >
      <LayoutGrid className="mr-2 size-4" aria-hidden="true" />
      {editMode ? '完成桌面编辑' : '编辑桌面小组件'}
    </ContextMenuItem>

    {allowedOrdered.length > 1 && (
      <>
        <ContextMenuSeparator />
        <ContextMenuLabel className="text-caption font-normal text-muted-foreground">
          小组件尺寸
        </ContextMenuLabel>
        <ContextMenuRadioGroup
          value={size}
          onValueChange={(next) => onResize(next as WidgetSize)}
        >
          {allowedOrdered.map((sz) => (
            <ContextMenuRadioItem
              key={sz}
              value={sz}
              data-testid={`widget-ctx-size-${instanceId}-${sz}`}
            >
              {WIDGET_SIZE_META[sz].label}
            </ContextMenuRadioItem>
          ))}
        </ContextMenuRadioGroup>
      </>
    )}

    {(canConfigure || definition.dataProviderKey) && <ContextMenuSeparator />}

    {canConfigure && (
      <ContextMenuItem
        data-testid={`widget-ctx-config-${instanceId}`}
        onSelect={onConfigure}
      >
        <SlidersHorizontal className="mr-2 size-4" aria-hidden="true" />
        编辑配置…
      </ContextMenuItem>
    )}

    {definition.dataProviderKey && (
      <ContextMenuItem
        data-testid={`widget-ctx-refresh-${instanceId}`}
        onSelect={onRefresh}
      >
        <RefreshCw className="mr-2 size-4" aria-hidden="true" />
        刷新数据
      </ContextMenuItem>
    )}

    <ContextMenuSeparator />

    <ContextMenuItem
      className="text-danger focus:bg-danger-soft focus:text-danger"
      data-testid={`widget-ctx-remove-${instanceId}`}
      onSelect={onRemove}
    >
      <Trash2 className="mr-2 size-4" aria-hidden="true" />
      移除小组件
    </ContextMenuItem>
  </ContextMenuContent>
);
