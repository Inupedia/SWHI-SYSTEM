import * as React from 'react';
import { Slot, Slottable } from '@radix-ui/react-slot';
import { ChevronLeft, ChevronRight, Menu } from 'lucide-react';
import * as m from 'motion/react-m';
import { cn } from '../lib/cn';
import { motionTransitions } from '../lib/motion';
import { Button } from '../ui/button';
import { ScrollArea } from '../ui/scroll-area';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '../ui/sheet';
import { Sidebar, SidebarContent } from '../ui/sidebar';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';

export interface AppShellUserInfo {
  displayName: string;
  login?: string;
  subtitle?: string;
}

export interface AppShellAuthBadge {
  label: string;
  tone?: 'success' | 'neutral' | 'warning';
  testId?: string;
  dataAuthMode?: string;
  className?: string;
}

/**
 * Canonical macOS 26 unified authentication status pill ("• SWHI 统一认证")
 * shared identically across Production Management, Files, and every independent app.
 */
export function AuthStatusBadge({
  label,
  tone = 'success',
  testId,
  dataAuthMode,
  className,
}: AppShellAuthBadge & { className?: string }) {
  return (
    <span
      data-slot="auth-status-badge"
      data-testid={testId}
      data-auth-mode={dataAuthMode}
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-supporting font-medium leading-none whitespace-nowrap',
        tone === 'warning'
          ? 'border-warning/25 bg-warning-soft text-warning'
          : tone === 'neutral'
            ? 'border-border bg-neutral-soft text-neutral'
            : 'border-success/25 bg-success-soft text-success',
        className
      )}
    >
      <span
        className={cn(
          'size-1.5 shrink-0 rounded-full',
          tone === 'warning'
            ? 'bg-warning'
            : tone === 'neutral'
              ? 'bg-neutral'
              : 'bg-success'
        )}
        aria-hidden="true"
      />
      {label}
    </span>
  );
}

export interface AppShellProps {
  /** Application title shown in the sidebar brand header. */
  appTitle: string;
  /** Concise subtitle shown directly under appTitle. */
  appSubtitle?: string;
  /** Square icon rendered inside the macOS 26 primary brand tile (size-9 rounded-lg). */
  appIcon: React.ReactNode;
  /** Optional click handler on the sidebar brand header (e.g., navigate home). */
  onBrandClick?: () => void;
  /** Optional custom brand header renderer (e.g., React Router Link). */
  renderBrand?: (collapsed: boolean, closeMobile?: () => void) => React.ReactNode;
  /** Accessible label for the desktop sidebar and mobile drawer (default: `${appTitle}导航`). */
  sidebarLabel?: string;
  /** Extra classes on SidebarContent (default: `px-2.5 py-3`). */
  sidebarContentClassName?: string;
  /** Sidebar navigation renderer; receives collapsed state & mobile sheet close callback. */
  renderNavigation: (collapsed: boolean, closeMobile?: () => void) => React.ReactNode;
  /** Unified bottom-left employee identity info (from SWHI System SDK). */
  user?: AppShellUserInfo | null;
  /** Optional custom footer override (falls back to canonical AppShellIdentityFooter). */
  renderFooter?: (collapsed: boolean) => React.ReactNode;
  /** Breadcrumb rendered in the frosted top header beside the sidebar collapse toggle. */
  breadcrumb: React.ReactNode;
  /** Unified top-right authentication status pill (matches S01 "• SWHI 统一认证"). */
  authBadge?: AppShellAuthBadge | null;
  /** Additional right-aligned controls in the frosted top header. */
  headerRight?: React.ReactNode;
  /** Optional banner or collapsible bar rendered between the top header and the main stage. */
  subHeader?: React.ReactNode;
  /**
   * Top header presentation mode (default: `'docked'` — unified pure-white frosted docked header
   * with bottom hairline, decoupled from `scrollStage`).
   * Set `'floating'` only when a page explicitly wants the translucent Scroll Edge Effect overlay header.
   */
  headerMode?: 'docked' | 'floating';
  /** Wrap main stage in S01 ScrollArea with scroll-fade & hairline progress bar (default: true). */
  scrollStage?: boolean;
  /** Extra classes on the main stage container. */
  stageClassName?: string;
  /** Skip-to-main accessible link label (set null to omit; default: "跳到主要内容"). */
  skipToMainLabel?: string | null;
  /** Controlled collapsed state (optional). */
  collapsed?: boolean;
  onCollapsedChange?: (next: boolean) => void;
  /** Controlled mobile drawer state (optional). */
  mobileOpen?: boolean;
  onMobileOpenChange?: (next: boolean) => void;
  /** Optional localStorage key to remember desktop sidebar collapsed state. */
  storageKey?: string;
  /** Root container data-testid. */
  testId?: string;
  className?: string;
  children: React.ReactNode;
  onDragOver?: React.DragEventHandler<HTMLDivElement>;
  onDragLeave?: React.DragEventHandler<HTMLDivElement>;
  onDrop?: React.DragEventHandler<HTMLDivElement>;
}

/**
 * Canonical macOS 26 bottom-left employee identity footer used across all InupediaOS apps.
 */
export function AppShellIdentityFooter({
  user,
  collapsed = false,
  testId,
}: {
  user?: AppShellUserInfo | null;
  collapsed?: boolean;
  testId?: string;
}) {
  if (!user?.displayName) {
    return (
      <div className="shrink-0 border-t border-sidebar-border p-2.5" data-print-hide>
        <div
          data-testid={testId}
          aria-busy="true"
          className={cn(
            'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left',
            collapsed && 'justify-center px-0'
          )}
        >
          <span className="size-9 shrink-0 rounded-full bg-muted/80" aria-hidden="true" />
          {!collapsed && (
            <span className="min-w-0 flex-1 space-y-1.5" aria-hidden="true">
              <span className="block h-3.5 w-20 rounded bg-muted/80" />
              <span className="block h-3 w-28 rounded bg-muted/60" />
            </span>
          )}
        </div>
      </div>
    );
  }

  const displayName = user.displayName;
  const subtitle =
    user.subtitle ?? (user.login ? `${user.login} · 系统统一授权` : '权限由 SWHI 系统托管');

  return (
    <div className="shrink-0 border-t border-sidebar-border p-2.5" data-print-hide>
      <div
        data-testid={testId}
        className={cn(
          'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left',
          collapsed && 'justify-center px-0'
        )}
        title={`${displayName}（${subtitle}）`}
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-control font-semibold text-accent-foreground">
          {displayName.slice(0, 1)}
        </span>
        {!collapsed && (
          <span className="min-w-0 flex-1">
            <strong className="block truncate text-control font-semibold text-foreground">
              {displayName}
            </strong>
            <small className="block truncate text-supporting text-muted-foreground">
              {subtitle}
            </small>
          </span>
        )}
      </div>
    </div>
  );
}

export interface AppShellNavGroupProps {
  label: string;
  collapsed?: boolean;
  first?: boolean;
  className?: string;
  children: React.ReactNode;
}

/**
 * Canonical macOS 26 sidebar navigation group with uniform spacing and collapsed visual separator.
 */
export function AppShellNavGroup({
  label,
  collapsed = false,
  first = false,
  className,
  children,
}: AppShellNavGroupProps) {
  return (
    <div
      role="group"
      aria-label={label}
      data-slot="app-shell-nav-group"
      data-collapsed={collapsed ? 'true' : undefined}
      className={cn(!first && (collapsed ? 'mt-2.5' : 'mt-4'), className)}
    >
      {collapsed ? (
        !first ? (
          <div
            role="separator"
            aria-orientation="horizontal"
            data-slot="app-shell-nav-separator"
            className="mx-auto mb-2.5 h-px w-7 rounded-full bg-sidebar-border"
          />
        ) : null
      ) : (
        <div className="mb-1 px-3 text-supporting font-medium text-muted-foreground">{label}</div>
      )}
      <div className="space-y-0.5">{children}</div>
    </div>
  );
}

export interface AppShellNavItemProps {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  collapsed?: boolean;
  count?: number;
  badge?: React.ReactNode;
  indicatorGroup?: string;
  testId?: string;
  /** Render as a custom interactive element (e.g. React Router Link) via Radix Slot. */
  asChild?: boolean;
  /** Override `aria-current` (defaults to `active ? 'page' : undefined` when omitted). */
  ariaCurrent?: React.AriaAttributes['aria-current'];
  /** Mark the nav item busy during a pending transition (`aria-busy`). */
  busy?: boolean;
  className?: string;
  onClick?: React.MouseEventHandler<HTMLElement>;
  children?: React.ReactNode;
}

/**
 * Canonical macOS 26 sidebar navigation row with S01 spring layoutId active pill,
 * uniform 40px (min-h-10) height, 14px text-control typography, optional `asChild`
 * link composition, expanded/collapsed count pill, and collapsed Radix Tooltip.
 */
const AppShellNavScopeContext = React.createContext<string>('');

export function AppShellNavItem(props: AppShellNavItemProps) {
  const {
    icon,
    label,
    active = false,
    collapsed = false,
    count,
    badge,
    indicatorGroup = 'app-shell-nav',
    testId,
    asChild = false,
    ariaCurrent,
    busy = false,
    className,
    onClick,
    children,
  } = props;

  const navScope = React.useContext(AppShellNavScopeContext);
  const resolvedIndicatorGroup = navScope ? `${indicatorGroup}-${navScope}` : indicatorGroup;
  const hasCount = typeof count === 'number' && count > 0;
  const formattedCount = hasCount ? (count > 99 ? '99+' : String(count)) : null;
  const hasExplicitAriaCurrent = Object.prototype.hasOwnProperty.call(props, 'ariaCurrent');
  const resolvedAriaCurrent = hasExplicitAriaCurrent ? ariaCurrent : active ? 'page' : undefined;
  const collapsedAriaLabel = hasCount ? `${label}（${count}）` : label;

  const rowClassName = cn(
    'app-press-row relative flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-control font-normal transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring lg:min-h-10',
    collapsed && 'justify-center px-0',
    active
      ? 'font-semibold text-sidebar-accent-foreground'
      : 'text-sidebar-foreground hover:bg-muted',
    className
  );

  const countNode =
    formattedCount !== null ? (
      <span
        data-slot="app-shell-nav-count"
        aria-hidden={collapsed ? true : undefined}
        className={cn(
          'tabular relative z-10 shrink-0 rounded-full bg-accent px-1.5 py-0.5 text-supporting font-medium leading-none text-accent-foreground',
          collapsed
            ? 'pointer-events-none absolute -right-0.5 -top-0.5 ml-0 inline-flex min-w-4 items-center justify-center px-1 ring-1 ring-sidebar'
            : 'ml-auto'
        )}
      >
        {formattedCount}
      </span>
    ) : null;

  const activePill = active ? (
    <m.span
      layoutId={resolvedIndicatorGroup}
      transition={motionTransitions.selection}
      className="pointer-events-none absolute inset-0 rounded-lg bg-sidebar-accent"
      aria-hidden="true"
    />
  ) : null;

  const iconNode = (
    <span className={cn('relative z-10 shrink-0', !active && 'text-muted-foreground')}>{icon}</span>
  );

  const labelNode = !collapsed ? (
    <span className="relative z-10 min-w-0 flex-1 truncate">{label}</span>
  ) : null;

  const badgeNode = !collapsed && badge ? <span className="relative z-10 shrink-0">{badge}</span> : null;

  const row = asChild ? (
    <Slot
      data-slot="app-shell-nav-item"
      data-active={active ? 'true' : undefined}
      data-testid={testId}
      aria-label={collapsed ? collapsedAriaLabel : undefined}
      aria-current={resolvedAriaCurrent}
      aria-busy={busy || undefined}
      onClick={onClick}
      className={rowClassName}
    >
      {activePill}
      {iconNode}
      {labelNode}
      <Slottable>{children}</Slottable>
      {countNode}
      {badgeNode}
    </Slot>
  ) : (
    <button
      type="button"
      data-slot="app-shell-nav-item"
      data-active={active ? 'true' : undefined}
      data-testid={testId}
      aria-label={collapsed ? collapsedAriaLabel : undefined}
      aria-current={resolvedAriaCurrent}
      aria-busy={busy || undefined}
      onClick={onClick}
      className={rowClassName}
    >
      {activePill}
      {iconNode}
      {labelNode}
      {countNode}
      {badgeNode}
    </button>
  );

  if (!collapsed) return row;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{row}</TooltipTrigger>
      <TooltipContent side="right" className="flex items-center gap-1.5">
        <span>{label}</span>
        {formattedCount !== null && (
          <span
            data-slot="app-shell-nav-tooltip-count"
            className="tabular rounded-full bg-accent px-1.5 py-0.5 text-supporting font-medium leading-none text-accent-foreground"
          >
            {formattedCount}
          </span>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * Canonical macOS 26 Application Window Shell for all InupediaOS apps.
 * Guarantees 100% consistent sidebar geometry (240px/64px collapsible + Liquid Glass blur),
 * frosted top header (56px + Breadcrumb + SWHI auth pill), ScrollArea scroll-fade & hairline
 * progress bar, and unified employee identity footer across Production Management, Files,
 * and every future independent app.
 */
export function AppShell({
  appTitle,
  appSubtitle,
  appIcon,
  onBrandClick,
  renderBrand: customRenderBrand,
  sidebarLabel,
  sidebarContentClassName = 'px-2.5 py-3',
  renderNavigation,
  user,
  renderFooter,
  breadcrumb,
  authBadge,
  headerRight,
  subHeader,
  headerMode = 'docked',
  scrollStage = true,
  stageClassName,
  skipToMainLabel = '跳到主要内容',
  collapsed: controlledCollapsed,
  onCollapsedChange,
  mobileOpen: controlledMobileOpen,
  onMobileOpenChange,
  storageKey,
  testId,
  className,
  children,
  onDragOver,
  onDragLeave,
  onDrop,
}: AppShellProps) {
  const [internalCollapsed, setInternalCollapsed] = React.useState<boolean>(() => {
    if (!storageKey || typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(storageKey) === '1';
    } catch {
      return false;
    }
  });
  const [internalMobileOpen, setInternalMobileOpen] = React.useState(false);
  const [stageScrolled, setStageScrolled] = React.useState(false);
  const mobileOpen = controlledMobileOpen ?? internalMobileOpen;
  const setMobileOpen = React.useCallback(
    (next: boolean) => {
      if (controlledMobileOpen === undefined) {
        setInternalMobileOpen(next);
      }
      onMobileOpenChange?.(next);
    },
    [controlledMobileOpen, onMobileOpenChange]
  );
  const mobileMenuTrigger = React.useRef<HTMLButtonElement>(null);
  const resolvedSidebarLabel = sidebarLabel ?? `${appTitle}导航`;

  const collapsed = controlledCollapsed ?? internalCollapsed;
  const toggleCollapsed = () => {
    const next = !collapsed;
    if (controlledCollapsed === undefined) {
      setInternalCollapsed(next);
      if (storageKey && typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(storageKey, next ? '1' : '0');
        } catch {
          // Ignore storage errors in sandboxed frames
        }
      }
    }
    onCollapsedChange?.(next);
  };

  const renderBrand = (isCollapsed: boolean, onClick?: () => void) => {
    const content = (
      <>
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground shadow-soft">
          {appIcon}
        </span>
        {!isCollapsed && (
          <span className="min-w-0">
            <strong className="block truncate text-body font-semibold leading-tight text-foreground">
              {appTitle}
            </strong>
            {appSubtitle && (
              <small className="block truncate text-supporting leading-tight text-muted-foreground">
                {appSubtitle}
              </small>
            )}
          </span>
        )}
      </>
    );

    const cls = cn(
      'flex h-14 w-full shrink-0 items-center gap-3 border-b border-sidebar-border px-4 text-left transition-colors',
      isCollapsed && 'justify-center px-0',
      onClick && 'hover:bg-muted/60'
    );

    if (onClick) {
      return (
        <button
          type="button"
          onClick={onClick}
          className={cn(cls, 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset')}
          aria-label={appTitle}
        >
          {content}
        </button>
      );
    }
    return <div className={cls}>{content}</div>;
  };

  const footer = (isCollapsed: boolean) =>
    renderFooter ? renderFooter(isCollapsed) : <AppShellIdentityFooter user={user} collapsed={isCollapsed} />;
  const floatingHeader = headerMode === 'floating' && scrollStage && !subHeader;

  return (
    <div
      data-testid={testId}
      className={cn('macos-shell-surface flex h-dvh w-full overflow-hidden text-foreground', className)}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {skipToMainLabel ? (
        <a
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-control focus:font-medium focus:text-primary-foreground"
          href="#main"
        >
          {skipToMainLabel}
        </a>
      ) : null}

      {/* Desktop macOS 26 Collapsible Frosted Sidebar with centered edge toggle */}
      <div className="relative hidden shrink-0 lg:flex" data-print-hide>
        <Sidebar collapsed={collapsed} aria-label={resolvedSidebarLabel} className="flex">
          <div data-slot="app-shell-sidebar-header" className="w-full shrink-0">
            {customRenderBrand ? customRenderBrand(collapsed) : renderBrand(collapsed, onBrandClick)}
          </div>
          <SidebarContent className={sidebarContentClassName}>
            {renderNavigation(collapsed)}
          </SidebarContent>
          {footer(collapsed)}
        </Sidebar>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              data-slot="app-shell-sidebar-toggle"
              aria-label={collapsed ? '展开导航' : '收起导航'}
              aria-expanded={!collapsed}
              onClick={toggleCollapsed}
              className="touch-target absolute top-1/2 right-0 z-30 h-10 w-5 -translate-y-1/2 translate-x-1/2 rounded-full border border-border/80 bg-card/95 p-0 text-muted-foreground shadow-sm backdrop-blur-sm transition-colors hover:bg-card hover:text-foreground"
            >
              {collapsed ? (
                <ChevronRight size={14} aria-hidden="true" />
              ) : (
                <ChevronLeft size={14} aria-hidden="true" />
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right">
            {collapsed ? '展开导航' : '收起导航'}
          </TooltipContent>
        </Tooltip>
      </div>

      {/* Narrow-viewport Sheet Drawer */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="left"
          aria-describedby={undefined}
          className="macos-sidebar-glass flex w-[min(300px,calc(100vw-1rem))] flex-col gap-0 border-sidebar-border p-0"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (document.activeElement === document.body) {
              mobileMenuTrigger.current?.focus({ preventScroll: true });
            }
          }}
        >
          <SheetHeader className="sr-only">
            <SheetTitle>{resolvedSidebarLabel}</SheetTitle>
          </SheetHeader>
          <div className="pr-10">
            {customRenderBrand
              ? customRenderBrand(false, () => setMobileOpen(false))
              : renderBrand(false, () => {
                  onBrandClick?.();
                  setMobileOpen(false);
                })}
          </div>
          <AppShellNavScopeContext.Provider value="mobile">
            <SidebarContent className={sidebarContentClassName}>
              {renderNavigation(false, () => setMobileOpen(false))}
            </SidebarContent>
          </AppShellNavScopeContext.Provider>
          {footer(false)}
        </SheetContent>
      </Sheet>

      {/* Right Main Column: Frosted Top Header + Optional SubHeader + Main Stage */}
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <header
          data-slot="app-shell-header"
          data-header-mode={floatingHeader ? 'floating' : 'docked'}
          data-scrolled={floatingHeader ? String(stageScrolled) : undefined}
          className={cn(
            'macos-header-glass z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border/80 px-3 lg:px-5',
            floatingHeader ? 'absolute inset-x-0 top-0' : 'relative'
          )}
          data-print-hide
        >
          <div className="flex min-w-0 items-center gap-2">
            <Button
              ref={mobileMenuTrigger}
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="打开导航"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(true)}
              className="shrink-0 text-muted-foreground lg:hidden"
            >
              <Menu size={18} />
            </Button>
            <div className="min-w-0">{breadcrumb}</div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {authBadge ? (
              <AuthStatusBadge
                label={authBadge.label}
                tone={authBadge.tone}
                testId={authBadge.testId}
                dataAuthMode={authBadge.dataAuthMode}
                className={authBadge.className}
              />
            ) : null}
            {headerRight}
          </div>
        </header>

        {subHeader}

        {scrollStage ? (
          <main
            id="main"
            tabIndex={-1}
            data-print-main
            className="macos-stage-surface flex min-h-0 flex-1 flex-col overflow-hidden [&_h1[tabindex='-1']:focus]:outline-none"
          >
            <ScrollArea
              className={cn(
                'min-h-0 flex-1 [--scroll-fade-color:var(--background)]',
                floatingHeader && '[--scroll-header-height:3.5rem]',
                stageClassName
              )}
              onScrollMetrics={
                floatingHeader
                  ? (metrics) => {
                      const next = metrics.overflow && metrics.top > 0.02;
                      setStageScrolled((prev) => (prev === next ? prev : next));
                    }
                  : undefined
              }
              viewportProps={floatingHeader ? { className: 'scroll-pt-14' } : undefined}
              contentClassName={cn('flex min-h-full flex-col', floatingHeader && 'pt-14')}
            >
              {children}
            </ScrollArea>
          </main>
        ) : (
          <main
            id="main"
            tabIndex={-1}
            data-print-main
            className={cn(
              "macos-stage-surface flex min-h-0 flex-1 flex-col overflow-hidden [&_h1[tabindex='-1']:focus]:outline-none",
              stageClassName
            )}
          >
            {children}
          </main>
        )}
      </div>
    </div>
  );
}
