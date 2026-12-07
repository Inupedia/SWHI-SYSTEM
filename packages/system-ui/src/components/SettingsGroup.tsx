import * as React from 'react';
import { cn } from '../lib/cn.js';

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
  <section className={cn('space-y-2.5', className)}>
    <div>
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
    </div>
    <div className="divide-y divide-border rounded-xl border border-border bg-card/85 shadow-sm">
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
  <div className="flex items-center justify-between gap-4 px-4 py-3">
    <div className="min-w-0">
      <div className="text-sm font-medium text-foreground">{label}</div>
      {hint && <div className="text-xs text-muted-foreground mt-0.5">{hint}</div>}
    </div>
    <div className="shrink-0">{control}</div>
  </div>
);
