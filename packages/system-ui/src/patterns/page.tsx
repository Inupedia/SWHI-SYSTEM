import * as React from 'react';

import { cn } from '../lib/cn';
import { ControlSizeProvider, type ControlSize } from '../ui/control-size';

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
  /** Leading slot (e.g. primary status SegmentedControl). */
  start?: React.ReactNode;
  /** Search slot (typically `<SearchInput />`). */
  search?: React.ReactNode;
  /** Filter dropdowns or filter triggers. */
  filters?: React.ReactNode;
  /** Trailing slot (view switchers, secondary/primary toolbar actions), pushed to the right with `ml-auto`. */
  end?: React.ReactNode;
}

/**
 * Context-driven business toolbar.
 * Automatically provides `ControlSizeProvider` (`'sm'` = `36px` by default) so nested
 * `SearchInput`, `SelectControl`, `SegmentedControl`, `Button`, `IconButton`, `DatePicker`,
 * and `SplitButton` align pixel-exact without manual `size` or `h-*` overrides.
 */
export const PageToolbar = React.forwardRef<HTMLDivElement, PageToolbarProps>(
  (
    {
      variant = 'attached',
      density = 'toolbar',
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

    return (
      <ControlSizeProvider value={controlSize}>
        <div
          ref={ref}
          role={role ?? 'toolbar'}
          data-slot="page-toolbar"
          data-variant={variant}
          data-control-size={controlSize}
          className={cn(
            'flex shrink-0 flex-wrap items-center gap-2',
            variant === 'attached' ? 'border-b border-border/80 px-4 py-2.5' : 'p-0',
            className
          )}
          {...props}
        >
          {start ? (
            <div data-slot="page-toolbar-start" className="flex min-w-0 flex-wrap items-center gap-2">
              {start}
            </div>
          ) : null}
          {search ? (
            <div data-slot="page-toolbar-search" className="min-w-0 max-w-80 flex-1">
              {search}
            </div>
          ) : null}
          {filters ? (
            <div data-slot="page-toolbar-filters" className="flex min-w-0 flex-wrap items-center gap-2">
              {filters}
            </div>
          ) : null}
          {children}
          {end ? (
            <div data-slot="page-toolbar-end" className="ml-auto flex shrink-0 flex-wrap items-center gap-2">
              {end}
            </div>
          ) : null}
        </div>
      </ControlSizeProvider>
    );
  }
);
PageToolbar.displayName = 'PageToolbar';

export function ToolbarGroup({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      role="group"
      data-slot="toolbar-group"
      className={cn('inline-flex min-w-0 flex-wrap items-center gap-2', className)}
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
