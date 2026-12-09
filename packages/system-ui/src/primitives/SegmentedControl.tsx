import * as React from 'react';
import { cn } from '../lib/cn.js';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
  iconOnly?: boolean;
  testId?: string;
}

export interface SegmentedControlProps<T extends string> {
  value: T;
  onValueChange: (value: T) => void;
  options: ReadonlyArray<SegmentedOption<T>>;
  ariaLabel: string;
  className?: string;
}

export function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  ariaLabel,
  className,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex h-8 items-center rounded-[10px] border border-border/70 bg-muted p-0.5',
        className
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={opt.label}
            title={opt.label}
            data-testid={opt.testId}
            onClick={() => onValueChange(opt.value)}
            className={cn(
              'app-press inline-flex h-full items-center justify-center gap-1.5 rounded-[8px] text-control font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              opt.iconOnly ? 'w-7 px-0' : 'px-2.5',
              active
                ? 'bg-card text-foreground shadow-soft'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {opt.icon}
            {!opt.iconOnly && <span>{opt.label}</span>}
          </button>
        );
      })}
    </div>
  );
}
