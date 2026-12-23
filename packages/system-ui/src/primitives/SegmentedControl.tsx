import * as React from 'react';
import { cva } from 'class-variance-authority';
import * as m from 'motion/react-m';
import { cn } from '../lib/cn.js';
import { motionTransitions } from '../motion/tokens.js';
import { useEffectiveReduceMotion } from '../provider.js';
import { useControlSize, type ControlSize } from '../ui/control-size.js';
import { nextRadioIndex } from '../ui/radio-group.js';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip.js';
import {
  measureOffsetWithin,
  useIsomorphicLayoutEffect,
  type LocalPillRect,
} from './local-pill.js';

export const segmentedControlVariants = cva(
  'relative items-center gap-0.5 border border-border/80 bg-foreground/[0.055] shadow-[inset_0_0.5px_1px_rgb(0_0_0/0.05)] dark:border-white/[0.08] dark:bg-white/[0.08] dark:shadow-[inset_0_0.5px_1px_rgb(0_0_0/0.22)]',
  {
    variants: {
      size: {
        default: 'h-(--control-height) rounded-md p-1',
        sm: 'h-(--control-height-sm) rounded-md p-0.5',
        xs: 'h-(--control-height-xs) rounded-sm p-0.5',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  }
);

const INNER_RADIUS_BY_SIZE: Record<ControlSize, string> = {
  xs: 'rounded-xs',
  sm: 'rounded-sm',
  default: 'rounded-xs',
};

const INNER_PADDING_BY_SIZE: Record<ControlSize, { text: string; iconOnly: string }> = {
  xs: { text: 'px-2', iconOnly: 'w-6.5 px-0' },
  sm: { text: 'px-2.5', iconOnly: 'w-7.5 px-0' },
  default: { text: 'px-3', iconOnly: 'w-8 px-0' },
};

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
   * Control height (`xs`: `32px`, `sm`: `36px`, `default`: `40px`).
   * Inherits `ControlSizeContext` when omitted.
   * `'md'` is accepted as a deprecated alias for `'default'`.
   */
  size?: ControlSize | 'md';
  /** Stretch segments evenly across the full width (panel / form rows). */
  fullWidth?: boolean;
  className?: string;
}

/**
 * The single segmented (single-choice) control of the design system.
 *
 * Use this instead of `Tabs` whenever there is no tab panel: it renders a real
 * `radiogroup` with roving focus, fixed outer height (`32px / 36px / 40px`) aligned
 * to `ControlSizeContext`, `h-full` inner segments, and a visible track border.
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
  const explicitSize: ControlSize | undefined = size === 'md' ? 'default' : size;
  const resolvedSize = useControlSize(explicitSize);
  const innerRadius = INNER_RADIUS_BY_SIZE[resolvedSize];
  const innerPadding = INNER_PADDING_BY_SIZE[resolvedSize];
  const reduced = useEffectiveReduceMotion();
  const trackRef = React.useRef<HTMLDivElement | null>(null);
  const buttonRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const matchedIndex = options.findIndex((opt) => opt.value === value);
  const activeIndex = Math.max(0, matchedIndex);
  const prevValueRef = React.useRef<T>(value);
  const [pillState, setPillState] = React.useState<{
    rect: LocalPillRect;
    animate: boolean;
  } | null>(null);

  const readActiveRect = React.useCallback((): LocalPillRect | null => {
    if (matchedIndex < 0) return null;
    const track = trackRef.current;
    const activeButton = buttonRefs.current[matchedIndex];
    if (!track || !activeButton) return null;
    return measureOffsetWithin(activeButton, track);
  }, [matchedIndex]);

  useIsomorphicLayoutEffect(() => {
    const valueChanged = prevValueRef.current !== value;
    prevValueRef.current = value;

    const nextRect = readActiveRect();
    if (!nextRect) {
      setPillState(null);
      return;
    }

    setPillState((prev) => {
      if (
        prev !== null &&
        prev.rect.left === nextRect.left &&
        prev.rect.top === nextRect.top &&
        prev.rect.width === nextRect.width &&
        prev.rect.height === nextRect.height
      ) {
        return prev;
      }
      return {
        rect: nextRect,
        animate: valueChanged && prev !== null && !reduced,
      };
    });
  }, [value, matchedIndex, options.length, resolvedSize, fullWidth, reduced, readActiveRect]);

  React.useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const syncWithoutAnimation = () => {
      const nextRect = readActiveRect();
      if (!nextRect) return;
      setPillState((prev) => {
        if (
          prev !== null &&
          prev.rect.left === nextRect.left &&
          prev.rect.top === nextRect.top &&
          prev.rect.width === nextRect.width &&
          prev.rect.height === nextRect.height
        ) {
          return prev;
        }
        return { rect: nextRect, animate: false };
      });
    };
    const observer = new ResizeObserver(syncWithoutAnimation);
    observer.observe(track);
    const activeButton = matchedIndex >= 0 ? buttonRefs.current[matchedIndex] : null;
    if (activeButton) observer.observe(activeButton);
    return () => observer.disconnect();
  }, [matchedIndex, options.length, readActiveRect]);

  const pillSurfaceClass = cn(
    'pointer-events-none border border-black/[0.06] bg-card shadow-soft dark:border-white/[0.12] dark:bg-white/[0.16] dark:shadow-[0_1px_2px_rgb(0_0_0/0.28),inset_0_0.5px_0_rgb(255_255_255/0.12)]',
    innerRadius
  );

  return (
    <div
      ref={trackRef}
      role="radiogroup"
      aria-label={ariaLabel}
      data-slot="segmented-control"
      data-control-size={resolvedSize}
      className={cn(
        segmentedControlVariants({ size: resolvedSize }),
        fullWidth ? 'grid w-full auto-cols-fr grid-flow-col' : 'inline-flex',
        className
      )}
    >
      {pillState && (
        <m.span
          aria-hidden="true"
          data-slot="segmented-control-pill"
          initial={false}
          animate={{
            x: pillState.rect.left,
            y: pillState.rect.top,
            width: pillState.rect.width,
            height: pillState.rect.height,
          }}
          transition={pillState.animate ? motionTransitions.selection : { duration: 0 }}
          className={cn('absolute left-0 top-0 z-0', pillSurfaceClass)}
        />
      )}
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
              'app-press relative z-10 inline-flex h-full items-center justify-center gap-1.5 whitespace-nowrap text-control font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              innerRadius,
              opt.iconOnly ? innerPadding.iconOnly : innerPadding.text,
              active ? 'text-foreground' : 'text-foreground/65 hover:text-foreground'
            )}
          >
            {active && !pillState && (
              <span
                aria-hidden="true"
                data-slot="segmented-control-pill"
                className={cn('absolute inset-0', pillSurfaceClass)}
              />
            )}
            <span className="relative z-10 inline-flex items-center justify-center gap-1.5">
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
