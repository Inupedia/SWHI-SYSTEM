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
  /** `sm`: compact 32px track (shell panels, toolbars). `md`: form-control height track. */
  size?: 'sm' | 'md';
  /** Stretch segments evenly across the full width (panel / form rows). */
  fullWidth?: boolean;
  className?: string;
}

/**
 * The single segmented (single-choice) control of the design system.
 *
 * Use this instead of `Tabs` whenever there is no tab panel: it renders a real
 * `radiogroup` with roving focus, and always draws a visible track border so it stays
 * legible on glass and on tinted cards.
 */
export function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  ariaLabel,
  size = 'sm',
  fullWidth = false,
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
      data-slot="segmented-control"
      className={cn(
        'items-center border border-border/80 bg-muted/80 shadow-[inset_0_1px_1px_rgb(15_23_42/0.04)]',
        size === 'md'
          ? 'min-h-(--control-height) gap-0.5 rounded-xl p-1'
          : 'h-8 rounded-[10px] p-0.5',
        fullWidth ? 'grid w-full auto-cols-fr grid-flow-col' : 'inline-flex',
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
            aria-label={opt.iconOnly ? opt.label : undefined}
            title={opt.iconOnly ? opt.label : undefined}
            tabIndex={tabStop ? 0 : -1}
            data-testid={opt.testId}
            data-state={active ? 'active' : 'inactive'}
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
              'app-press relative inline-flex items-center justify-center gap-1.5 whitespace-nowrap text-control font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              size === 'md' ? 'h-8 rounded-lg' : 'h-full rounded-[8px]',
              opt.iconOnly ? 'w-7 px-0' : size === 'md' ? 'px-3' : 'px-2.5',
              active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {active && (
              <motion.span
                aria-hidden="true"
                layoutId={`segmented-pill-${indicatorId}`}
                transition={motionTransitions.selection}
                className={cn(
                  'pointer-events-none absolute inset-0 border border-border/60 bg-card shadow-soft',
                  size === 'md' ? 'rounded-lg' : 'rounded-[8px]'
                )}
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
