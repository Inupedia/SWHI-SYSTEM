import * as React from 'react';
import type { UserAvatarSpec } from '@swhi/system-contracts';
import { Slot, Slottable } from '@radix-ui/react-slot';
import { ChevronDown, ChevronLeft, Menu } from 'lucide-react';
import * as m from 'motion/react-m';
import { cn } from '../lib/cn';
import { motionTransitions } from '../lib/motion';
import { Button } from '../ui/button';
import { ScrollArea } from '../ui/scroll-area';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '../ui/sheet';
import { Sidebar, SidebarContent } from '../ui/sidebar';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import { UserAvatar } from '../ui/user-avatar';

export interface AppShellUserInfo {
  id?: string;
  displayName: string;
  login?: string;
  subtitle?: string;
  avatar?: UserAvatarSpec | null;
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
  /** Optional compact action rendered on the trailing edge of the brand header when expanded (e.g. "New chat"). */
  brandAction?: React.ReactNode;
  /** Optional custom brand header renderer (e.g., React Router Link). */
  renderBrand?: (collapsed: boolean, closeMobile?: () => void) => React.ReactNode;
  /** Sidebar expanded width preset: 'default' (240px) or 'wide' (288px, for master-detail/messaging lists). Both collapse to 64px with the same centered edge toggle. */
  sidebarWidth?: 'default' | 'wide';
  /** Accessible label for the desktop sidebar and mobile drawer (default: `${appTitle}导航`). */
  sidebarLabel?: string;
  /** Optional custom labels for the canonical centered right-edge collapse toggle. */
  sidebarToggleLabel?: { expand: string; collapse: string };
  /** Extra classes on SidebarContent (default: `px-2.5 py-3`). */
  sidebarContentClassName?: string;
  /** Optional pinned top zone rendered between the brand header and scrollable SidebarContent (e.g. search + filter pills wrapped in AppShellCollapsibleSection). */
  renderSidebarTop?: (collapsed: boolean, closeMobile?: () => void) => React.ReactNode;
  /** Sidebar navigation renderer; receives collapsed state & mobile sheet close callback. */
  renderNavigation: (collapsed: boolean, closeMobile?: () => void) => React.ReactNode;
  /** Unified bottom-left employee identity info (from SWHI System SDK). */
  user?: AppShellUserInfo | null;
  /** Optional custom footer override (falls back to canonical AppShellIdentityFooter). */
  renderFooter?: (collapsed: boolean) => React.ReactNode;
  /** Breadcrumb rendered in the frosted top header beside the sidebar collapse toggle. */
  breadcrumb: React.ReactNode;
  /** Right-aligned controls in the frosted top header. */
  headerRight?: React.ReactNode;
  /** Optional banner or collapsible bar rendered between the top header and the main stage. */
  subHeader?: React.ReactNode;
  /**
   * Top header presentation mode (default: `'docked'` — unified pure-white frosted docked header
   * with bottom hairline, decoupled from `scrollStage`).
   * Set `'floating'` only when a page explicitly wants the translucent Scroll Edge Effect overlay header.
   */
  headerMode?: 'docked' | 'floating';
  /** Wrap main stage in shared ScrollArea with subtle hairline progress bar (default: true). */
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
 * Locks avatar center on the x = 32px sidebar axis (10px outer + 4px inner + 18px half-avatar)
 * so expanding/collapsing the sidebar causes 0px horizontal jump.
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
          className="flex w-full items-center overflow-hidden rounded-lg py-2 pl-1 pr-2 text-left"
        >
          <span className="size-9 shrink-0 rounded-full bg-muted/80" aria-hidden="true" />
          <span
            data-motion-opacity-confirm=""
            aria-hidden="true"
            className={cn(
              'min-w-0 overflow-hidden whitespace-nowrap transition-[opacity,max-width,transform] duration-(--motion-collapse-label) ease-(--motion-ease-label)',
              collapsed
                ? 'pointer-events-none max-w-0 -translate-x-1 opacity-0 delay-0'
                : 'max-w-[168px] flex-1 translate-x-0 opacity-100 delay-[90ms]'
            )}
          >
            <span className="block space-y-1.5 pl-3">
              <span className="block h-3.5 w-20 rounded bg-muted/80" />
              <span className="block h-3 w-28 rounded bg-muted/60" />
            </span>
          </span>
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
        className="flex w-full items-center overflow-hidden rounded-lg py-2 pl-1 pr-2 text-left"
        title={`${displayName}（${subtitle}）`}
      >
        <UserAvatar
          avatar={user.avatar}
          displayName={displayName}
          seed={user.id ?? user.login ?? displayName}
          size="lg"
          toneClassName="bg-accent text-accent-foreground"
          decorative
        />
        <span
          data-slot="app-shell-identity-text"
          data-motion-opacity-confirm=""
          aria-hidden={collapsed || undefined}
          className={cn(
            'min-w-0 overflow-hidden whitespace-nowrap transition-[opacity,max-width,transform] duration-(--motion-collapse-label) ease-(--motion-ease-label)',
            collapsed
              ? 'pointer-events-none max-w-0 -translate-x-1 opacity-0 delay-0'
              : 'max-w-[168px] flex-1 translate-x-0 opacity-100 delay-[90ms]'
          )}
        >
          <span className="block min-w-0 pl-3">
            <strong className="block truncate text-control font-semibold text-foreground">
              {displayName}
            </strong>
            <small className="block truncate text-supporting text-muted-foreground">
              {subtitle}
            </small>
          </span>
        </span>
      </div>
    </div>
  );
}

export interface AppShellCollapsibleSectionProps {
  /** When true, smoothly collapses section height to 0fr and fades opacity to 0. */
  collapsed?: boolean;
  className?: string;
  contentClassName?: string;
  children: React.ReactNode;
}

/**
 * SDK-native smooth `grid-template-rows: 1fr <-> 0fr` + opacity collapsible wrapper
 * for app-specific sidebar blocks (e.g., recent apps or active project cards) so they
 * glide away cleanly during sidebar collapse without layout jumps.
 */
export function AppShellCollapsibleSection({
  collapsed = false,
  className,
  contentClassName,
  children,
}: AppShellCollapsibleSectionProps) {
  return (
    <div
      data-slot="app-shell-collapsible-section"
      data-state={collapsed ? 'collapsed' : 'expanded'}
      data-motion-opacity-confirm=""
      aria-hidden={collapsed || undefined}
      inert={collapsed || undefined}
      className={cn(
        'grid transition-[grid-template-rows,opacity] duration-(--motion-collapse) ease-out-soft',
        collapsed
          ? 'pointer-events-none grid-rows-[0fr] opacity-0'
          : 'grid-rows-[1fr] opacity-100',
        className
      )}
    >
      <div className={cn('min-h-0 overflow-hidden', contentClassName)}>
        {children}
      </div>
    </div>
  );
}

export interface AppShellBrandProps {
  /** Application title shown in the sidebar brand header. */
  title: string;
  /** Concise subtitle shown directly under title. */
  subtitle?: string;
  /** Square icon rendered inside the macOS 26 primary brand tile (size-9 rounded-lg). */
  icon: React.ReactNode;
  /** Sidebar collapsed state; keeps icon locked on the x = 32px axis (0px jump). */
  collapsed?: boolean;
  /** Optional trailing action button shown when expanded and smoothly hidden when collapsed. */
  action?: React.ReactNode;
  /** Render as a custom interactive element (e.g. React Router Link) via Radix Slot. */
  asChild?: boolean;
  onClick?: React.MouseEventHandler<HTMLElement>;
  className?: string;
  children?: React.ReactNode;
}

/**
 * Canonical macOS 26 sidebar brand header locked to the x = 32px icon axis
 * (14px pl-3.5 + 18px half-icon = 32px) so sidebar expand/collapse has 0px horizontal jump.
 */
export function AppShellBrand({
  title,
  subtitle,
  icon,
  collapsed = false,
  action,
  asChild = false,
  onClick,
  className,
  children,
}: AppShellBrandProps) {
  const actionNode = action ? (
    <span
      data-slot="app-shell-brand-action"
      data-motion-opacity-confirm=""
      aria-hidden={collapsed || undefined}
      className={cn(
        'ml-auto shrink-0 overflow-hidden transition-[opacity,max-width,transform] duration-(--motion-collapse-label) ease-(--motion-ease-label)',
        collapsed
          ? 'pointer-events-none max-w-0 -translate-x-1 opacity-0 delay-0'
          : 'max-w-16 translate-x-0 opacity-100 delay-[90ms]'
      )}
    >
      {action}
    </span>
  ) : null;

  const content = (
    <>
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground shadow-soft">
        {icon}
      </span>
      <span
        data-slot="app-shell-brand-text"
        data-motion-opacity-confirm=""
        aria-hidden={collapsed || undefined}
        className={cn(
          'min-w-0 overflow-hidden whitespace-nowrap transition-[opacity,max-width,transform] duration-(--motion-collapse-label) ease-(--motion-ease-label)',
          collapsed
            ? 'pointer-events-none max-w-0 -translate-x-1 opacity-0 delay-0'
            : 'max-w-[176px] flex-1 translate-x-0 opacity-100 delay-[90ms]'
        )}
      >
        <span className="block min-w-0 pl-3">
          <strong className="block truncate text-body font-semibold leading-tight text-foreground">
            {title}
          </strong>
          {subtitle && (
            <small className="block truncate text-supporting leading-tight text-muted-foreground">
              {subtitle}
            </small>
          )}
        </span>
      </span>
    </>
  );

  const cls = cn(
    'flex h-14 w-full shrink-0 items-center overflow-hidden border-b border-sidebar-border pl-3.5 pr-3 text-left transition-colors',
    (onClick || asChild) && !action && 'hover:bg-muted/60',
    className
  );

  if (asChild) {
    return (
      <Slot
        data-slot="app-shell-brand"
        onClick={onClick}
        className={cn(
          cls,
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset'
        )}
      >
        {content}
        <Slottable>{children}</Slottable>
      </Slot>
    );
  }

  if (onClick && action) {
    return (
      <div data-slot="app-shell-brand" className={cls}>
        <button
          type="button"
          onClick={onClick}
          aria-label={title}
          className="flex min-w-0 flex-1 items-center rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {content}
        </button>
        {actionNode}
      </div>
    );
  }

  if (onClick) {
    return (
      <button
        type="button"
        data-slot="app-shell-brand"
        onClick={onClick}
        className={cn(
          cls,
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset'
        )}
        aria-label={title}
      >
        {content}
      </button>
    );
  }

  return (
    <div data-slot="app-shell-brand" className={cls}>
      {content}
      {actionNode}
    </div>
  );
}

export interface AppShellNavGroupProps {
  label: string;
  collapsed?: boolean;
  first?: boolean;
  /** When true, expanded mode renders a clickable group disclosure while collapsed mode keeps all items visible on the icon rail with zero DOM swap. */
  collapsible?: boolean;
  /** Controlled expanded state for `collapsible` groups (default: true). */
  open?: boolean;
  /** Toggle callback for `collapsible` groups. */
  onOpenChange?: (open: boolean) => void;
  className?: string;
  children: React.ReactNode;
}

/**
 * Canonical macOS 26 sidebar navigation group with fixed header slot (0px vertical jump)
 * and smooth cross-fade between the group title (or collapsible trigger) and centered
 * hairline divider when collapsed.
 */
export function AppShellNavGroup({
  label,
  collapsed = false,
  first = false,
  collapsible = false,
  open = true,
  onOpenChange,
  className,
  children,
}: AppShellNavGroupProps) {
  return (
    <div
      role="group"
      aria-label={label}
      data-slot="app-shell-nav-group"
      data-collapsed={collapsed ? 'true' : undefined}
      className={cn(!first && 'mt-3', className)}
    >
      <div className={cn('relative mb-1 flex items-center', collapsible ? 'h-8' : 'h-6')}>
        {collapsible ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            data-slot="app-shell-nav-group-trigger"
            data-motion-opacity-confirm=""
            aria-expanded={open}
            aria-hidden={collapsed || undefined}
            tabIndex={collapsed ? -1 : undefined}
            onClick={() => onOpenChange?.(!open)}
            className={cn(
              'w-full justify-between gap-2 rounded-lg px-3 text-left text-supporting font-medium text-muted-foreground transition-[opacity,transform,background-color,color] duration-(--motion-collapse-label) ease-(--motion-ease-label) hover:bg-muted hover:text-foreground',
              collapsed
                ? 'pointer-events-none -translate-x-1 opacity-0 delay-0'
                : 'translate-x-0 opacity-100 delay-[90ms]'
            )}
          >
            <span className="truncate">{label}</span>
            <ChevronDown
              size={14}
              aria-hidden="true"
              className={cn(
                'shrink-0 text-muted-foreground transition-transform duration-(--motion-feedback) ease-out-soft',
                open ? 'rotate-0' : '-rotate-90'
              )}
            />
          </Button>
        ) : (
          <span
            data-slot="app-shell-nav-group-label"
            data-motion-opacity-confirm=""
            aria-hidden={collapsed || undefined}
            className={cn(
              'block w-full truncate px-3 text-supporting font-medium text-muted-foreground transition-[opacity,transform] duration-(--motion-collapse-label) ease-(--motion-ease-label)',
              collapsed
                ? 'pointer-events-none -translate-x-1 opacity-0 delay-0'
                : 'translate-x-0 opacity-100 delay-[90ms]'
            )}
          >
            {label}
          </span>
        )}
        {!first ? (
          <div
            role={collapsed ? 'separator' : undefined}
            aria-orientation={collapsed ? 'horizontal' : undefined}
            aria-hidden={!collapsed || undefined}
            data-slot="app-shell-nav-separator"
            data-motion-opacity-confirm=""
            className={cn(
              'pointer-events-none absolute left-2 top-1/2 h-px w-7 -translate-y-1/2 rounded-full bg-sidebar-border transition-opacity duration-(--motion-collapse-label) ease-(--motion-ease-label)',
              collapsed ? 'opacity-100 delay-[60ms]' : 'opacity-0 delay-0'
            )}
          />
        ) : null}
      </div>
      {collapsible ? (
        <AppShellCollapsibleSection collapsed={!collapsed && !open}>
          <div className="space-y-0.5">{children}</div>
        </AppShellCollapsibleSection>
      ) : (
        <div className="space-y-0.5">{children}</div>
      )}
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
 * Canonical macOS 26 sidebar navigation row with Production Management spring layoutId active pill,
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
    'app-press-row relative flex min-h-11 w-full items-center rounded-lg py-2 pl-3 pr-2.5 text-left text-control font-normal transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring lg:min-h-10',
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
          'tabular relative z-10 shrink-0 rounded-full bg-accent px-1.5 py-0.5 text-supporting font-medium leading-none text-accent-foreground transition-opacity duration-(--motion-collapse-label) ease-(--motion-ease-label)',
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
    <span
      className={cn(
        'relative z-10 inline-flex size-5 shrink-0 items-center justify-center',
        !active && 'text-muted-foreground'
      )}
    >
      {icon}
    </span>
  );

  const labelNode = (
    <span
      data-slot="app-shell-nav-label"
      data-motion-opacity-confirm=""
      aria-hidden={collapsed || undefined}
      className={cn(
        'relative z-10 min-w-0 overflow-hidden whitespace-nowrap transition-[opacity,max-width,transform] duration-(--motion-collapse-label) ease-(--motion-ease-label)',
        collapsed
          ? 'pointer-events-none max-w-0 -translate-x-1 opacity-0 delay-0'
          : 'max-w-[164px] flex-1 translate-x-0 opacity-100 delay-[90ms]'
      )}
    >
      <span className="block truncate pl-2.5">{label}</span>
    </span>
  );

  const badgeNode = badge ? (
    <span
      data-slot="app-shell-nav-badge"
      data-motion-opacity-confirm=""
      aria-hidden={collapsed || undefined}
      className={cn(
        'relative z-10 shrink-0 overflow-hidden whitespace-nowrap transition-[opacity,max-width,transform] duration-(--motion-collapse-label) ease-(--motion-ease-label)',
        collapsed
          ? 'pointer-events-none max-w-0 -translate-x-1 opacity-0 delay-0'
          : 'ml-1.5 max-w-[80px] translate-x-0 opacity-100 delay-[90ms]'
      )}
    >
      {badge}
    </span>
  ) : null;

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
 * Guarantees 100% consistent sidebar geometry (240px/64px collapsible + Liquid Glass chrome),
 * docked top header (56px + Breadcrumb + optional headerRight), ScrollArea with subtle hairline
 * progress bar, and unified employee identity footer across Production Management, Files,
 * and every independent app.
 */
export function AppShell({
  appTitle,
  appSubtitle,
  appIcon,
  onBrandClick,
  brandAction,
  renderBrand: customRenderBrand,
  sidebarWidth = 'default',
  sidebarLabel,
  sidebarToggleLabel,
  sidebarContentClassName = 'px-2.5 py-3',
  renderSidebarTop,
  renderNavigation,
  user,
  renderFooter,
  breadcrumb,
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
  const wasMobileOpenRef = React.useRef(mobileOpen);
  const resolvedSidebarLabel = sidebarLabel ?? `${appTitle}导航`;

  React.useEffect(() => {
    const wasOpen = wasMobileOpenRef.current;
    wasMobileOpenRef.current = mobileOpen;
    if (!wasOpen || mobileOpen || typeof document === 'undefined') return;
    const active = document.activeElement as HTMLElement | null;
    const insideDialog = Boolean(active?.closest?.('[role="dialog"]'));
    if (
      !active ||
      active === document.body ||
      active === document.documentElement ||
      insideDialog
    ) {
      mobileMenuTrigger.current?.focus({ preventScroll: true });
    }
  }, [mobileOpen]);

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

  const renderBrand = (isCollapsed: boolean, onClick?: () => void) => (
    <AppShellBrand
      title={appTitle}
      subtitle={appSubtitle}
      icon={appIcon}
      action={brandAction}
      collapsed={isCollapsed}
      onClick={onClick}
    />
  );

  const toggleExpandLabel = sidebarToggleLabel?.expand ?? '展开导航';
  const toggleCollapseLabel = sidebarToggleLabel?.collapse ?? '收起导航';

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
        <Sidebar
          collapsed={collapsed}
          width={sidebarWidth}
          aria-label={resolvedSidebarLabel}
          className="flex"
        >
          <div data-slot="app-shell-sidebar-header" className="w-full shrink-0">
            {customRenderBrand ? customRenderBrand(collapsed) : renderBrand(collapsed, onBrandClick)}
          </div>
          {renderSidebarTop ? (
            <div data-slot="app-shell-sidebar-top" className="w-full shrink-0">
              {renderSidebarTop(collapsed)}
            </div>
          ) : null}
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
              aria-label={collapsed ? toggleExpandLabel : toggleCollapseLabel}
              aria-expanded={!collapsed}
              onClick={toggleCollapsed}
              className="touch-target absolute top-1/2 right-0 z-30 h-10 w-5 -translate-y-1/2 translate-x-1/2 rounded-full border border-border/80 bg-card/95 p-0 text-muted-foreground shadow-sm backdrop-blur-sm transition-colors hover:bg-card hover:text-foreground"
            >
              <ChevronLeft
                size={14}
                aria-hidden="true"
                className={cn(
                  'transition-transform duration-(--motion-collapse) ease-out-soft',
                  collapsed && 'rotate-180'
                )}
              />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right">
            {collapsed ? toggleExpandLabel : toggleCollapseLabel}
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
            const active = document.activeElement;
            const sheetEl = event.currentTarget as HTMLElement | null;
            if (
              !active ||
              active === document.body ||
              active === document.documentElement ||
              (sheetEl && sheetEl.contains(active))
            ) {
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
          {renderSidebarTop ? (
            <div data-slot="app-shell-sidebar-top" className="w-full shrink-0">
              {renderSidebarTop(false, () => setMobileOpen(false))}
            </div>
          ) : null}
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
                'min-h-0 flex-1',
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
