import * as React from 'react';
import { motion } from 'motion/react';
import { cn } from '../lib/cn.js';
import { motionTransitions } from '../motion/tokens.js';
import { nextRadioIndex } from '../ui/radio-group.js';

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
  const indicatorId = React.useId();
  const buttonRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === value)
  );

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex h-8 items-center rounded-[10px] border border-border/70 bg-muted p-0.5',
        className
      )}
    >
      {options.map((opt, index) => {
        const active = opt.value === value;
        const tabStop = index === activeIndex;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              buttonRefs.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={opt.label}
            title={opt.label}
            tabIndex={tabStop ? 0 : -1}
            data-testid={opt.testId}
            onClick={() => onValueChange(opt.value)}
            onKeyDown={(event) => {
              const nextIdx = nextRadioIndex(index, options.length, event.key);
              if (nextIdx === null) return;
              event.preventDefault();
              const target = options[nextIdx];
              if (target) {
                onValueChange(target.value);
                buttonRefs.current[nextIdx]?.focus();
              }
            }}
            className={cn(
              'app-press relative inline-flex h-full items-center justify-center gap-1.5 rounded-[8px] text-control font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              opt.iconOnly ? 'w-7 px-0' : 'px-2.5',
              active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {active && (
              <motion.span
                aria-hidden="true"
                layoutId={`segmented-pill-${indicatorId}`}
                transition={motionTransitions.selection}
                className="pointer-events-none absolute inset-0 rounded-[8px] bg-card shadow-soft"
              />
            )}
            <span className="relative z-10 inline-flex items-center justify-center gap-1.5">
              {opt.icon}
              {!opt.iconOnly && <span>{opt.label}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
