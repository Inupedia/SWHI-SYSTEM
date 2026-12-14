import * as React from 'react';
import { cn } from '../../lib/cn.js';
import { ScrollArea } from '../../ui/scroll-area';

export interface NavigatorProps {
  header?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

/**
 * @deprecated Prefer `AppShell` sidebar navigation (`SidebarContent` + `AppShellNavGroup` + `AppShellNavItem`).
 * Retained for App Factory templates and legacy layout compatibility.
 */
export const Navigator: React.FC<NavigatorProps> = ({ header, footer, className, children }) => (
  <div className={cn('flex h-full flex-col overflow-hidden', className)}>
    {header && <div className="shrink-0 border-b border-border px-3 py-2.5">{header}</div>}
    <ScrollArea className="min-h-0 flex-1" contentClassName="px-2 py-2.5">
      <nav className="space-y-4">{children}</nav>
    </ScrollArea>
    {footer && <div className="shrink-0 border-t border-border px-3 py-2">{footer}</div>}
  </div>
);

export interface NavigatorSectionProps {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

/**
 * @deprecated Prefer `AppShellNavGroup` inside `AppShell`.
 */
export const NavigatorSection: React.FC<NavigatorSectionProps> = ({
  title,
  action,
  children,
  className,
}) => (
  <div className={cn('space-y-0.5', className)}>
    <div className="flex items-center justify-between px-2 pb-1">
      <span className="text-caption font-semibold text-muted-foreground">{title}</span>
      {action}
    </div>
    <div className="space-y-0.5">{children}</div>
  </div>
);

export interface NavigatorItemProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: React.ReactNode;
  label: string;
  badge?: React.ReactNode;
  active?: boolean;
  indent?: number;
}

/**
 * @deprecated Prefer `AppShellNavItem` inside `AppShell`.
 */
export const NavigatorItem: React.FC<NavigatorItemProps> = ({
  icon,
  label,
  badge,
  active = false,
  indent = 0,
  className,
  style,
  ...props
}) => (
  <button
    type="button"
    aria-current={active ? 'page' : undefined}
    style={{ paddingLeft: `${8 + indent * 14}px`, ...style }}
    className={cn(
      'flex w-full items-center justify-between gap-2 rounded-lg py-1.5 pr-2 text-left text-control transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50',
      active
        ? 'bg-primary/12 font-medium text-primary'
        : 'text-foreground/85 hover:bg-secondary/80 hover:text-foreground',
      className
    )}
    {...props}
  >
    <span className="flex min-w-0 items-center gap-2">
      {icon && <span className="shrink-0 opacity-80">{icon}</span>}
      <span className="truncate">{label}</span>
    </span>
    {badge !== undefined && badge !== null && (
      <span
        className={cn(
          'shrink-0 rounded-md px-1.5 py-0.5 text-caption tabular-nums',
          active ? 'bg-primary/15 text-primary' : 'bg-secondary text-muted-foreground'
        )}
      >
        {badge}
      </span>
    )}
  </button>
);
