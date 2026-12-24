'use client';

import * as React from 'react';
import { cva } from 'class-variance-authority';

import { cn } from '../lib/cn';
import { useLiquidGlassTheme } from '../lib/liquid-glass-surface';
import { useControlSize, type ControlSize } from '../ui/control-size';
import { nextRadioIndex } from '../ui/radio-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import { GlassLayer } from '#liquid-glass/glass-layer';
import { GlassLens } from '#liquid-glass/glass-lens';

export const segmentedControlVariants = cva(
  'relative isolate items-center gap-1 rounded-full border border-border/80 bg-foreground/[0.055] p-1 shadow-[inset_0_0.5px_1px_rgb(0_0_0/0.05)] dark:border-white/[0.10] dark:bg-white/[0.08] dark:shadow-[inset_0_0.5px_1px_rgb(0_0_0/0.22)]',
  {
    variants: {
      size: {
        md: 'h-(--control-height) rounded-full p-1',
        lg: 'h-(--control-height-lg) rounded-full p-1',
      },
    },
    defaultVariants: {
      size: 'md',
    },
  }
);

const INNER_PADDING_BY_SIZE: Record<ControlSize, { text: string; iconOnly: string }> = {
  md: { text: 'px-3.5', iconOnly: 'w-9 px-0' },
  lg: { text: 'px-4', iconOnly: 'w-10 px-0' },
};

const TRACK_OPTICS = {
  shadow: 0,
  light: 0,
  rim: 0.7,
  mirror: 0.25,
  pointerLight: false,
} as const;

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
  /**
   * Unified Liquid Glass control height (`md`: `40px`, `lg`: `48px`).
   * Inherits `ControlSizeContext` when omitted.
   */
  size?: ControlSize;
  /** Stretch segments evenly across the full width (panel / form rows). */
  fullWidth?: boolean;
  className?: string;
}

/**
 * Single-choice Liquid Glass segmented control powered by `bilalgursen/liquid-glass`
 * `GlassLayer` + travelling `GlassLens` magnifying optics (`40px` / `48px`).
 */
export function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  ariaLabel,
  size,
  fullWidth = false,
  className,
}: SegmentedControlProps<T>) {
  const glass = useLiquidGlassTheme();
  const resolvedSize = useControlSize(size);
  const innerPadding = INNER_PADDING_BY_SIZE[resolvedSize];
  const buttonRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const matchedIndex = options.findIndex((opt) => opt.value === value);
  const activeIndex = Math.max(0, matchedIndex);
  const showGlass = !glass.isSolid;
  const frostedTrack = showGlass && (glass.surface === 'frosted' || glass.surface === 'hybrid');

  const pillSurfaceClass =
    'pointer-events-none absolute inset-0 rounded-full border border-black/[0.06] bg-card shadow-soft [[data-glass-moving]_&]:opacity-0 dark:border-white/[0.12] dark:bg-white/[0.16] dark:shadow-[0_1px_2px_rgb(0_0_0/0.28),inset_0_0.5px_0_rgb(255_255_255/0.12)]';

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      data-glass-host=""
      data-slot="segmented-control"
      data-control-size={resolvedSize}
      className={cn(
        segmentedControlVariants({ size: resolvedSize }),
        fullWidth ? 'grid w-full auto-cols-fr grid-flow-col' : 'inline-flex',
        className
      )}
    >
      {frostedTrack ? (
        <GlassLayer surface={glass.surface} swell={false} pull={false} optics={TRACK_OPTICS} />
      ) : null}
      {showGlass ? <GlassLens value={value} surface={glass.surface} /> : null}
      {options.map((opt, index) => {
        const active = opt.value === value;
        const tabStop = index === activeIndex;
        const btnNode = (
          <button
            key={opt.value}
            ref={(el) => {
              buttonRefs.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={opt.iconOnly ? opt.label : undefined}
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
              'relative inline-flex h-full cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full text-control font-medium transition-colors duration-200 outline-none select-none [[data-glass-moving]_&]:transition-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:shrink-0',
              opt.iconOnly ? innerPadding.iconOnly : innerPadding.text,
              active
                ? 'text-foreground [[data-glass-traveling]_&]:text-muted-foreground'
                : 'text-foreground/65 hover:text-foreground'
            )}
          >
            {active ? (
              <span
                aria-hidden="true"
                data-glass-highlight=""
                data-slot="segmented-control-pill"
                className={pillSurfaceClass}
              />
            ) : null}
            <span className="relative z-20 inline-flex items-center justify-center gap-1.5">
              {opt.icon}
              {!opt.iconOnly && <span>{opt.label}</span>}
            </span>
          </button>
        );
        return opt.iconOnly ? (
          <Tooltip key={opt.value}>
            <TooltipTrigger asChild>{btnNode}</TooltipTrigger>
            <TooltipContent>{opt.label}</TooltipContent>
          </Tooltip>
        ) : (
          btnNode
        );
      })}
    </div>
  );
}
