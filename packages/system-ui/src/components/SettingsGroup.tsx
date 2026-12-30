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
  /** Optional associated control id (e.g. a Switch id) so clicking the row label toggles the control. */
  htmlFor?: string;
  /**
   * Short persistent state shown beside the label (e.g. a `ToneBadge` "已保存").
   * Lives in the flexible label column so it never shifts or narrows the control.
   */
  status?: React.ReactNode;
  control: React.ReactNode;
}

export const SettingsRow: React.FC<SettingsRowProps> = ({
  label,
  hint,
  htmlFor,
  status,
  control,
}) => {
  const LabelTag = htmlFor ? 'label' : 'div';
  return (
    <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5">
      <LabelTag
        htmlFor={htmlFor}
        className={cn(
          'min-w-0 flex-[1_1_12rem] [overflow-wrap:anywhere]',
          htmlFor && 'cursor-pointer select-none'
        )}
      >
        {status ? (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-control font-medium text-foreground">{label}</span>
            {status}
          </div>
        ) : (
          <div className="text-control font-medium text-foreground">{label}</div>
        )}
        {hint && <div className="mt-0.5 text-supporting text-muted-foreground">{hint}</div>}
      </LabelTag>
      <div className="min-w-0 max-w-full [overflow-wrap:anywhere]">{control}</div>
    </div>
  );
};
