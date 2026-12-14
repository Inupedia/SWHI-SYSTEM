import * as React from 'react';
import { cn } from '../../lib/cn.js';
import { CloseButton } from '../../primitives/CloseButton.js';
import { ScrollArea } from '../../ui/scroll-area';

export interface InspectorProps {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  onClose?: () => void;
  footer?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

/**
 * @deprecated Prefer composing detail drawers/panels inside `AppShell` using `ScrollArea` and `RecordDrawer`.
 * Retained for App Factory templates and legacy layout compatibility.
 */
export const Inspector: React.FC<InspectorProps> = ({
  title,
  subtitle,
  badge,
  onClose,
  footer,
  className,
  children,
}) => (
  <div className={cn('flex h-full flex-col overflow-hidden', className)}>
    <div className="flex shrink-0 items-start justify-between gap-2 border-b border-border px-4 py-3">
      <div className="min-w-0 space-y-1">
        <div className="flex items-center gap-2">
          <h2 className="truncate text-control font-semibold text-foreground">{title}</h2>
          {badge}
        </div>
        {subtitle && <div className="truncate text-caption text-muted-foreground">{subtitle}</div>}
      </div>
      {onClose && <CloseButton size="sm" aria-label="折叠检查器" onClick={onClose} />}
    </div>
    <ScrollArea className="min-h-0 flex-1" contentClassName="space-y-4 px-4 py-3.5">
      {children}
    </ScrollArea>
    {footer && <div className="shrink-0 border-t border-border bg-card/80 px-4 py-3">{footer}</div>}
  </div>
);

export interface InspectorSectionProps {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

/**
 * @deprecated Prefer composing sections inside `AppShell` using `SettingsGroup` or semantic cards.
 */
export const InspectorSection: React.FC<InspectorSectionProps> = ({
  title,
  action,
  children,
  className,
}) => (
  <section className={cn('space-y-2', className)}>
    <div className="flex items-center justify-between">
      <h3 className="text-caption font-semibold text-muted-foreground">
        {title}
      </h3>
      {action}
    </div>
    <div className="space-y-1.5">{children}</div>
  </section>
);

export interface InspectorFieldProps {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}

/**
 * @deprecated Prefer `KeyValue` / `Field` patterns inside `AppShell`.
 */
export const InspectorField: React.FC<InspectorFieldProps> = ({ label, value, mono = false }) => (
  <div className="flex items-baseline justify-between gap-3 text-caption">
    <span className="shrink-0 text-muted-foreground">{label}</span>
    <span className={cn('min-w-0 truncate text-right font-medium text-foreground', mono && 'tabular-nums')}>
      {value}
    </span>
  </div>
);
