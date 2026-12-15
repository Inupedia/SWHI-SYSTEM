import * as React from 'react';
import { ListFilter, MoreHorizontal, RotateCcw } from 'lucide-react';

import { cn } from '../lib/cn';
import { Button, IconButton } from '../ui/button';
import { ControlSizeProvider, type ControlSize } from '../ui/control-size';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';

export { PageHeader, type PageHeaderProps } from './patterns';

/* -------------------------------------------------------------------------- */
/*  AppPage                                                                   */
/* -------------------------------------------------------------------------- */

const APP_PAGE_WIDTH_CLASSES = {
  full: '',
  contained: 'mx-auto max-w-6xl',
  narrow: 'mx-auto max-w-4xl',
} as const;

export type AppPageLayout = 'viewport' | 'scroll';
export type AppPageWidth = keyof typeof APP_PAGE_WIDTH_CLASSES;

export interface AppPageProps extends React.HTMLAttributes<HTMLDivElement> {
  /**
   * - `'scroll'` (default): natural vertical flow page inside `AppShell` scroll stage.
   * - `'viewport'`: full-height flex column (`h-full min-h-0 flex-1 overflow-hidden`) for fixed-viewport tables/browsers.
   */
  layout?: AppPageLayout;
  /**
   * Horizontal measure constraint:
   * - `'full'` (default): full stage width
   * - `'contained'`: `max-w-6xl mx-auto`
   * - `'narrow'`: `max-w-4xl mx-auto`
   */
  width?: AppPageWidth;
}

/**
 * Standard business page container inside `AppShell`.
 * Locks uniform padding (`px-5 py-4 lg:px-6 lg:py-5`) and section rhythm (`gap-4`)
 * so every first-party and generated app shares identical page geometry on the solid canvas.
 */
export const AppPage = React.forwardRef<HTMLDivElement, AppPageProps>(
  ({ layout = 'scroll', width = 'full', className, children, ...props }, ref) => {
    return (
      <div
        ref={ref}
        data-slot="app-page"
        data-layout={layout}
        data-width={width}
        className={cn(
          'flex w-full min-w-0 flex-col gap-4 px-5 py-4 lg:px-6 lg:py-5 print:block',
          layout === 'viewport' ? 'h-full min-h-0 flex-1 overflow-hidden' : 'min-h-full',
          APP_PAGE_WIDTH_CLASSES[width],
          className
        )}
        {...props}
      >
        {children}
      </div>
    );
  }
);
AppPage.displayName = 'AppPage';

/* -------------------------------------------------------------------------- */
/*  PageToolbar                                                               */
/* -------------------------------------------------------------------------- */

export type PageToolbarVariant = 'attached' | 'standalone';
export type PageToolbarDensity = 'toolbar' | 'comfortable' | 'compact';

export const PAGE_TOOLBAR_DENSITY_TO_CONTROL_SIZE: Readonly<
  Record<PageToolbarDensity, ControlSize>
> = {
  toolbar: 'sm',
  comfortable: 'default',
  compact: 'xs',
};

export interface PageToolbarContextValue {
  /** Measured inner toolbar width in pixels (`null` during SSR / before first layout measurement). */
  width: number | null;
  /** True once measured and container width is below `collapseBelow` (fold secondary filters/actions). */
  isCompact: boolean;
  /** True once measured and container width is below `narrowBelow` (clean two-band narrow layout). */
  isNarrow: boolean;
}

const DEFAULT_TOOLBAR_CONTEXT: PageToolbarContextValue = {
  width: null,
  isCompact: false,
  isNarrow: false,
};

export const PageToolbarContext =
  React.createContext<PageToolbarContextValue>(DEFAULT_TOOLBAR_CONTEXT);

/**
 * Read the enclosing `<PageToolbar>`'s measured container width & responsive tier.
 * Allows toolbar controls to fold secondary filters or actions based on real container width
 * instead of global viewport media queries.
 */
export function usePageToolbarContext(): PageToolbarContextValue {
  return React.useContext(PageToolbarContext);
}

export type PageToolbarSlot =
  | React.ReactNode
  | ((context: PageToolbarContextValue) => React.ReactNode);

function resolveSlot(
  slot: PageToolbarSlot | undefined,
  context: PageToolbarContextValue
): React.ReactNode {
  if (typeof slot === 'function') {
    return slot(context);
  }
  return slot;
}

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? React.useLayoutEffect : React.useEffect;

export interface PageToolbarProps extends React.HTMLAttributes<HTMLDivElement> {
  /**
   * - `'attached'` (default): sits at the top of a `ContentSurface variant="card"` with bottom hairline (`border-b border-border/80 px-4 py-2.5`).
   * - `'standalone'`: sits cleanly above a `ContentSurface variant="plain"` with zero outer frame/padding.
   */
  variant?: PageToolbarVariant;
  /**
   * Control height density propagated via `ControlSizeProvider`:
   * - `'toolbar'` (default) -> `'sm'` (`36px`)
   * - `'comfortable'` -> `'default'` (`40px`)
   * - `'compact'` -> `'xs'` (`32px`)
   */
  density?: PageToolbarDensity;
  /**
   * Container width threshold (px) below which `isCompact` becomes `true`,
   * signaling render-prop slots and children to fold secondary filters/actions
   * into popovers/overflow menus so the toolbar stays strictly single-row.
   * Defaults to `820`.
   */
  collapseBelow?: number;
  /**
   * Container width threshold (px) below which `isNarrow` becomes `true`,
   * transitioning cleanly to an aligned two-band stack instead of ragged `ml-auto` wrapping.
   * Defaults to `540`.
   */
  narrowBelow?: number;
  /** Leading slot (e.g. primary status SegmentedControl, TabsList, or calendar period stepper). */
  start?: PageToolbarSlot;
  /** Search slot (typically `<SearchInput />`). Protected minimum usable width (`min-w-[10.5rem]`) in desktop rows. */
  search?: React.ReactNode;
  /** Filter dropdowns or filter triggers. Accepts a render function receiving `{ width, isCompact, isNarrow }`. */
  filters?: PageToolbarSlot;
  /** Trailing slot (view switchers, secondary/primary toolbar actions), pushed to the right with `ml-auto`. */
  end?: PageToolbarSlot;
}

/**
 * Context-driven, container-aware business toolbar.
 * Automatically provides `ControlSizeProvider` (`'sm'` = `36px` by default) and
 * `PageToolbarContext` (via `ResizeObserver`) so nested `SearchInput`, `SelectControl`,
 * `SegmentedControl`, `Button`, `IconButton`, `ToolbarFilterPopover`, `ToolbarOverflowMenu`,
 * `DatePicker`, and `SplitButton` align pixel-exact on a single row without manual `size`
 * overrides or awkward two-row wraps.
 */
export const PageToolbar = React.forwardRef<HTMLDivElement, PageToolbarProps>(
  (
    {
      variant = 'attached',
      density = 'toolbar',
      collapseBelow = 820,
      narrowBelow = 540,
      start,
      search,
      filters,
      end,
      className,
      children,
      role,
      ...props
    },
    ref
  ) => {
    const controlSize = PAGE_TOOLBAR_DENSITY_TO_CONTROL_SIZE[density];
    const localRef = React.useRef<HTMLDivElement | null>(null);
    const [measuredWidth, setMeasuredWidth] = React.useState<number | null>(null);

    const setCombinedRef = React.useCallback(
      (node: HTMLDivElement | null) => {
        localRef.current = node;
        if (typeof ref === 'function') {
          ref(node);
        } else if (ref) {
          ref.current = node;
        }
      },
      [ref]
    );

    useIsomorphicLayoutEffect(() => {
      const node = localRef.current;
      if (!node) return;
      const recordWidth = (rawWidth: number) => {
        if (!Number.isFinite(rawWidth) || rawWidth <= 0) return;
        const rounded = Math.round(rawWidth);
        setMeasuredWidth((prev) => {
          if (prev === null) return rounded;
          // Only re-render when crossing a threshold or shifting noticeably
          const prevCompact = prev < collapseBelow;
          const nextCompact = rounded < collapseBelow;
          const prevNarrow = prev < narrowBelow;
          const nextNarrow = rounded < narrowBelow;
          if (prevCompact !== nextCompact || prevNarrow !== nextNarrow) return rounded;
          return Math.abs(rounded - prev) >= 16 ? rounded : prev;
        });
      };

      recordWidth(node.clientWidth);
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(([entry]) => {
        if (entry) recordWidth(entry.contentRect.width);
      });
      observer.observe(node);
      return () => observer.disconnect();
    }, [collapseBelow, narrowBelow]);

    const contextValue = React.useMemo<PageToolbarContextValue>(
      () => ({
        width: measuredWidth,
        isCompact: measuredWidth !== null && measuredWidth < collapseBelow,
        isNarrow: measuredWidth !== null && measuredWidth < narrowBelow,
      }),
      [measuredWidth, collapseBelow, narrowBelow]
    );

    const renderedStart = resolveSlot(start, contextValue);
    const renderedFilters = resolveSlot(filters, contextValue);
    const renderedEnd = resolveSlot(end, contextValue);
    const isNarrow = contextValue.isNarrow;

    return (
      <ControlSizeProvider value={controlSize}>
        <PageToolbarContext.Provider value={contextValue}>
          <div
            ref={setCombinedRef}
            role={role ?? 'toolbar'}
            data-slot="page-toolbar"
            data-variant={variant}
            data-control-size={controlSize}
            data-toolbar-compact={contextValue.isCompact ? 'true' : 'false'}
            data-toolbar-narrow={isNarrow ? 'true' : 'false'}
            className={cn(
              'flex shrink-0 flex-wrap items-center gap-2',
              variant === 'attached' ? 'border-b border-border/80 px-4 py-2.5' : 'p-0',
              className
            )}
            {...props}
          >
            {renderedStart ? (
              <div
                data-slot="page-toolbar-start"
                className={cn(
                  'flex min-w-0 items-center gap-2',
                  isNarrow ? 'flex-wrap' : 'shrink-0 flex-nowrap'
                )}
              >
                {renderedStart}
              </div>
            ) : null}
            {search ? (
              <div
                data-slot="page-toolbar-search"
                className={cn(
                  'min-w-0 flex-1 [&>*]:w-full',
                  isNarrow ? 'max-w-none basis-full' : 'min-w-[10.5rem] max-w-80'
                )}
              >
                {search}
              </div>
            ) : null}
            {renderedFilters ? (
              <div
                data-slot="page-toolbar-filters"
                className={cn(
                  'flex min-w-0 items-center gap-2',
                  isNarrow ? 'flex-wrap' : 'shrink-0 flex-nowrap'
                )}
              >
                {renderedFilters}
              </div>
            ) : null}
            {children}
            {renderedEnd ? (
              <div
                data-slot="page-toolbar-end"
                className={cn(
                  'flex shrink-0 items-center gap-2',
                  isNarrow ? 'ml-auto flex-wrap' : 'ml-auto flex-nowrap'
                )}
              >
                {renderedEnd}
              </div>
            ) : null}
          </div>
        </PageToolbarContext.Provider>
      </ControlSizeProvider>
    );
  }
);
PageToolbar.displayName = 'PageToolbar';

export interface ToolbarGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Allow items within the group to wrap onto multiple lines (defaults to `false` to preserve atomic clusters). */
  wrap?: boolean;
}

export function ToolbarGroup({ className, wrap = false, ...props }: ToolbarGroupProps) {
  return (
    <div
      role="group"
      data-slot="toolbar-group"
      className={cn(
        'inline-flex min-w-0 shrink-0 items-center gap-2',
        wrap ? 'flex-wrap' : 'flex-nowrap',
        className
      )}
      {...props}
    />
  );
}

/**
 * Joined macOS-style button cluster (e.g. `< | 今天 | >` period navigation).
 * Joins adjacent outline `Button` / `IconButton` children into a single seamless control capsule
 * while keeping each child's native `ControlSizeContext` height (`32 / 36 / 40px`) and focus ring.
 */
export function ToolbarButtonGroup({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      role="group"
      data-slot="toolbar-button-group"
      className={cn(
        'inline-flex shrink-0 items-center',
        '[&>*]:shadow-none [&>*:not(:first-child)]:-ml-px [&>*:not(:first-child)]:rounded-l-none [&>*:not(:last-child)]:rounded-r-none',
        '[&>*:focus-visible]:relative [&>*:focus-visible]:z-10',
        className
      )}
      {...props}
    />
  );
}

export function ToolbarSeparator({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      data-slot="toolbar-separator"
      className={cn('mx-0.5 h-5 w-px shrink-0 bg-border/80', className)}
      {...props}
    />
  );
}

export interface ToolbarFilterPopoverProps {
  /** Visible trigger button text (defaults to `'筛选'`). */
  label?: string;
  /** Popover heading text (defaults to `'筛选条件'`). */
  title?: string;
  /** Number of active filters managed by this popover; displays an accent count pill when > 0. */
  activeCount?: number;
  /** Optional reset handler; displays a quiet reset action in the popover header when `activeCount > 0`. */
  onReset?: () => void;
  /** Reset button label (defaults to `'重置'`). */
  resetLabel?: string;
  /** Popover horizontal alignment relative to trigger (defaults to `'end'`). */
  align?: 'start' | 'center' | 'end';
  /** Render icon-only trigger (with accessible `aria-label`) for tight spaces. */
  iconOnly?: boolean;
  /** Optional custom trigger icon (defaults to `<ListFilter>`). */
  icon?: React.ReactNode;
  /** Controlled open state. */
  open?: boolean;
  /** Controlled open-change handler. */
  onOpenChange?: (open: boolean) => void;
  /** Trigger button extra className. */
  triggerClassName?: string;
  /** Popover content extra className (defaults to `w-80`). */
  contentClassName?: string;
  /** Filter controls rendered inside `<ControlSizeProvider value="default">` (`40px` comfortable fields). */
  children: React.ReactNode;
}

/**
 * Standard macOS 26 frosted filter popover for `<PageToolbar>`.
 * Keeps toolbars strictly single-row by folding secondary filter fields into a structured,
 * non-blocking `.macos-popover-glass` popover with live updates, active count badge, and 1-click reset.
 */
export function ToolbarFilterPopover({
  label = '筛选',
  title = '筛选条件',
  activeCount = 0,
  onReset,
  resetLabel = '重置',
  align = 'end',
  iconOnly = false,
  icon,
  open,
  onOpenChange,
  triggerClassName,
  contentClassName,
  children,
}: ToolbarFilterPopoverProps) {
  const active = activeCount > 0;
  const accessibleLabel = active ? `${label}，已启用 ${activeCount} 项` : label;

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        {iconOnly ? (
          <IconButton
            type="button"
            variant="outline"
            data-toolbar-filter-trigger=""
            aria-label={accessibleLabel}
            className={cn(
              'relative shrink-0',
              active && 'border-primary/40 bg-accent/50 text-foreground',
              triggerClassName
            )}
          >
            {icon ?? <ListFilter size={15} aria-hidden="true" />}
            {active ? (
              <span
                className="absolute -right-1 -top-1 grid size-4.5 place-items-center rounded-full bg-primary text-caption font-medium tabular text-primary-foreground"
                aria-hidden="true"
              >
                {activeCount}
              </span>
            ) : null}
          </IconButton>
        ) : (
          <Button
            type="button"
            variant="outline"
            data-toolbar-filter-trigger=""
            aria-label={accessibleLabel}
            className={cn(
              'relative shrink-0 gap-1.5',
              active && 'border-primary/40 bg-accent/50 text-foreground',
              triggerClassName
            )}
          >
            {icon ?? <ListFilter size={15} aria-hidden="true" />}
            <span>{label}</span>
            {active ? (
              <span
                className="grid min-w-5 h-5 place-items-center rounded-full bg-primary px-1 text-caption font-medium tabular text-primary-foreground"
                aria-hidden="true"
              >
                {activeCount}
              </span>
            ) : null}
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent
        align={align}
        sideOffset={6}
        className={cn('w-80 max-w-[calc(100vw-2rem)] space-y-3 p-4', contentClassName)}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-control font-semibold text-foreground">{title}</span>
          {active && onReset ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="gap-1 px-2 text-supporting text-muted-foreground hover:text-foreground"
              onClick={onReset}
            >
              <RotateCcw size={12} aria-hidden="true" />
              {resetLabel}
            </Button>
          ) : null}
        </div>
        <ControlSizeProvider value="default">
          <div className="space-y-3 [&_[role=combobox]]:w-full">{children}</div>
        </ControlSizeProvider>
      </PopoverContent>
    </Popover>
  );
}

export interface ToolbarOverflowMenuProps {
  /** Accessible label for the overflow trigger button (defaults to `'更多操作'`). */
  label?: string;
  /** Dropdown alignment (defaults to `'end'`). */
  align?: 'start' | 'center' | 'end';
  /** Trigger variant (defaults to `'outline'`). */
  variant?: 'outline' | 'ghost';
  /** Trigger extra className. */
  triggerClassName?: string;
  /** Menu content extra className. */
  contentClassName?: string;
  /** `DropdownMenuItem` / `DropdownMenuSeparator` children. */
  children: React.ReactNode;
}

/**
 * Standard compact overflow menu (`···`) for folding secondary `<PageToolbar>` actions
 * when container width tightens, preserving single-row toolbar geometry.
 */
export function ToolbarOverflowMenu({
  label = '更多操作',
  align = 'end',
  variant = 'outline',
  triggerClassName,
  contentClassName,
  children,
}: ToolbarOverflowMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          type="button"
          variant={variant}
          data-toolbar-overflow-trigger=""
          aria-label={label}
          title={label}
          className={cn('shrink-0', triggerClassName)}
        >
          <MoreHorizontal size={16} aria-hidden="true" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        sideOffset={6}
        className={cn('min-w-44 rounded-xl border-border p-1 shadow-float', contentClassName)}
      >
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* -------------------------------------------------------------------------- */
/*  ContentSurface & PageBody                                                 */
/* -------------------------------------------------------------------------- */

export type ContentSurfaceVariant = 'card' | 'plain' | 'split';

export interface ContentSurfaceProps extends React.HTMLAttributes<HTMLElement> {
  /**
   * - `'card'` (default): structured bordered surface (`rounded-2xl border border-border/85 bg-card shadow-soft overflow-hidden`).
   * - `'plain'`: frameless content container for multi-card grids, workshops, or bento layouts.
   * - `'split'`: structured multi-pane split container with crisp border, divider, and scroll bounds.
   */
  variant?: ContentSurfaceVariant;
  as?: 'section' | 'div' | 'article';
}

export const ContentSurface = React.forwardRef<HTMLElement, ContentSurfaceProps>(
  ({ variant = 'card', as = 'section', className, children, ...props }, ref) => {
    const Comp = as as React.ElementType;
    return (
      <Comp
        ref={ref}
        data-slot="content-surface"
        data-variant={variant}
        className={cn(
          'flex min-h-0 min-w-0 flex-1',
          variant === 'card' &&
            'flex-col overflow-hidden rounded-2xl border border-border/85 bg-card shadow-soft',
          variant === 'plain' && 'flex-col gap-4',
          variant === 'split' &&
            'overflow-hidden rounded-2xl border border-border/85 bg-card shadow-soft divide-x divide-border/80 max-lg:flex-col max-lg:divide-x-0 max-lg:divide-y',
          className
        )}
        {...props}
      >
        {children}
      </Comp>
    );
  }
);
ContentSurface.displayName = 'ContentSurface';

export interface PageBodyProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Inner padding preset (`'none'` default for edge-to-edge tables/lists; `'default'` = `p-4 lg:p-5`). */
  padding?: 'none' | 'default';
}

export const PageBody = React.forwardRef<HTMLDivElement, PageBodyProps>(
  ({ padding = 'none', className, children, ...props }, ref) => {
    return (
      <div
        ref={ref}
        data-slot="page-body"
        className={cn(
          'flex min-h-0 min-w-0 flex-1 flex-col',
          padding === 'default' && 'p-4 lg:p-5',
          className
        )}
        {...props}
      >
        {children}
      </div>
    );
  }
);
PageBody.displayName = 'PageBody';
