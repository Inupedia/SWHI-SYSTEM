import * as React from 'react';
import { Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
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
  const displayName = user?.displayName || '当前登录用户';
  const subtitle =
    user?.subtitle ?? (user?.login ? `${user.login} · 系统统一授权` : '权限由 SWHI 系统托管');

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

/**
 * Canonical macOS 26 sidebar navigation group with uniform spacing and collapsed divider.
 */
export function AppShellNavGroup({
  label,
  collapsed = false,
  first = false,
  children,
}: {
  label: string;
  collapsed?: boolean;
  first?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(!first && (collapsed ? 'mt-2 border-t border-sidebar-border pt-2' : 'mt-4'))}
    >
      {!collapsed && (
        <div className="mb-1 px-3 text-supporting font-medium text-muted-foreground">{label}</div>
      )}
      <div className="space-y-0.5">{children}</div>
    </div>
  );
}

/**
 * Canonical macOS 26 sidebar navigation row with S01 spring layoutId active pill,
 * uniform 40px (min-h-10) height, 15px text-body typography, and collapsed Tooltip.
 */
const AppShellNavScopeContext = React.createContext<string>('');

export function AppShellNavItem({
  icon,
  label,
  active = false,
  collapsed = false,
  count,
  badge,
  indicatorGroup = 'app-shell-nav',
  testId,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  collapsed?: boolean;
  count?: number;
  badge?: React.ReactNode;
  indicatorGroup?: string;
  testId?: string;
  onClick: () => void;
}) {
  const navScope = React.useContext(AppShellNavScopeContext);
  const resolvedIndicatorGroup = navScope ? `${indicatorGroup}-${navScope}` : indicatorGroup;
  const row = (
    <button
      type="button"
      data-testid={testId}
      aria-label={collapsed ? label : undefined}
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
      className={cn(
        'app-press-row relative flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-control font-normal transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring lg:min-h-10',
        collapsed && 'justify-center px-0',
        active
          ? 'font-semibold text-sidebar-accent-foreground'
          : 'text-sidebar-foreground hover:bg-muted'
      )}
    >
      {active && (
        <m.span
          layoutId={resolvedIndicatorGroup}
          transition={motionTransitions.selection}
          className="pointer-events-none absolute inset-0 rounded-lg bg-sidebar-accent"
          aria-hidden="true"
        />
      )}
      <span className={cn('relative z-10 shrink-0', !active && 'text-muted-foreground')}>{icon}</span>
      {!collapsed && <span className="relative z-10 min-w-0 flex-1 truncate">{label}</span>}
      {!collapsed && typeof count === 'number' && count > 0 && (
        <span
          className={cn(
            'tabular relative z-10 ml-auto shrink-0 rounded-full bg-accent px-1.5 py-0.5 text-supporting font-medium leading-none text-accent-foreground'
          )}
        >
          {count}
        </span>
      )}
      {!collapsed && badge && <span className="relative z-10 shrink-0">{badge}</span>}
    </button>
  );

  if (!collapsed) return row;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{row}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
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
  authBadge: _authBadge,
  headerRight,
  subHeader,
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

      {/* Desktop macOS 26 Collapsible Frosted Sidebar */}
      <Sidebar collapsed={collapsed} aria-label={resolvedSidebarLabel} data-print-hide>
        {customRenderBrand ? customRenderBrand(collapsed) : renderBrand(collapsed, onBrandClick)}
        <SidebarContent className={sidebarContentClassName}>
          {renderNavigation(collapsed)}
        </SidebarContent>
        {footer(collapsed)}
      </Sidebar>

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
      <div className="macos-stage-surface relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <header
          className={cn(
            'macos-header-glass flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border/80 px-3 lg:px-5',
            scrollStage && !subHeader && 'absolute inset-x-0 top-0 z-20'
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
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={collapsed ? '展开导航' : '收起导航'}
                  onClick={toggleCollapsed}
                  className="hidden shrink-0 text-muted-foreground lg:inline-flex"
                >
                  {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{collapsed ? '展开导航' : '收起导航'}</TooltipContent>
            </Tooltip>
            <div className="min-w-0">{breadcrumb}</div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {headerRight}
          </div>
        </header>

        {subHeader}

        {scrollStage ? (
          <main
            id="main"
            tabIndex={-1}
            data-print-main
            className="flex min-h-0 flex-1 flex-col overflow-hidden [&_h1[tabindex='-1']:focus]:outline-none"
          >
            <ScrollArea
              className={cn(
                'min-h-0 flex-1 [--scroll-fade-color:var(--background)]',
                !subHeader && '[--scroll-header-height:3.5rem]',
                stageClassName
              )}
              viewportProps={!subHeader ? { className: 'scroll-pt-14' } : undefined}
              contentClassName={cn('flex min-h-full flex-col', !subHeader && 'pt-14')}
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
              "flex min-h-0 flex-1 flex-col overflow-hidden [&_h1[tabindex='-1']:focus]:outline-none",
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
