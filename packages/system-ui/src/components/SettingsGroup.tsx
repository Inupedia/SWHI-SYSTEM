import * as React from 'react';
import { cn } from '../lib/cn';

export interface SettingsGroupProps {
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}

export const SettingsGroup: React.FC<SettingsGroupProps> = ({
  title,
  description,
  children,
  className,
}) => (
  <section
    className={cn(
      'min-w-0 space-y-2.5',
      '[&_[data-slot=tone-badge]]:shrink-0 [&_[data-slot=tone-badge]]:whitespace-nowrap',
      className
    )}
  >
    <div>
      <h3 className="text-section-title font-semibold text-foreground">{title}</h3>
      {description && (
        <p className="mt-0.5 text-supporting text-muted-foreground">{description}</p>
      )}
    </div>
    <div className="surface-frame divide-y divide-border overflow-hidden">
      {children}
    </div>
  </section>
);

export interface SettingsRowProps {
  label: string;
  hint?: string;
  control: React.ReactNode;
}

export const SettingsRow: React.FC<SettingsRowProps> = ({ label, hint, control }) => (
  <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5">
    <div className="min-w-0 flex-[1_1_12rem] [overflow-wrap:anywhere]">
      <div className="text-control font-medium text-foreground">{label}</div>
      {hint && <div className="mt-0.5 text-supporting text-muted-foreground">{hint}</div>}
    </div>
    <div className="min-w-0 max-w-full [overflow-wrap:anywhere]">{control}</div>
  </div>
);
