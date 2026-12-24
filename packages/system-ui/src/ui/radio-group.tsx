'use client';

import { useRef, type KeyboardEvent } from 'react';

import { cn } from '../lib/cn';
import { useLiquidGlassTheme } from '../lib/liquid-glass-surface';
import { useGlassCap } from '#liquid-glass/controls/Checkbox';

export interface RadioOption {
  value: string;
  title: string;
  description?: string;
}

export function nextRadioIndex(current: number, count: number, key: string): number | null {
  if (count <= 0) return null;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key === 'ArrowDown' || key === 'ArrowRight') return (current + 1) % count;
  if (key === 'ArrowUp' || key === 'ArrowLeft') return (current - 1 + count) % count;
  return null;
}

function GlassRadioDot({
  checked,
  pressed,
  color,
}: {
  checked: boolean;
  pressed: () => boolean;
  color: string;
}) {
  const canvas = useGlassCap({
    box: 20,
    radius: 50,
    on: checked,
    pressed,
    swell: 1.18,
    color,
    drawMark(ctx, progress, cx, cy, b) {
      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx, cy, b * 0.21 * progress, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    },
    mark: (
      <span className="absolute inset-0 grid place-items-center">
        <span className="size-2 rounded-full bg-white" />
      </span>
    ),
  });

  return (
    <span
      aria-hidden="true"
      className="relative mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full"
    >
      {canvas}
    </span>
  );
}

/**
 * Liquid Glass radio group powered by `bilalgursen/liquid-glass` `useGlassCap` circular lenses.
 */
export function RadioGroup({
  label,
  value,
  onValueChange,
  options,
  disabled = false,
  className,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  options: readonly RadioOption[];
  disabled?: boolean;
  className?: string;
}) {
  const glass = useLiquidGlassTheme();
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pressedIndexRef = useRef<number | null>(null);
  const selected = options.findIndex((option) => option.value === value);
  const tabIndex = selected >= 0 ? selected : 0;

  function choose(index: number) {
    const option = options[index];
    if (!option) return;
    onValueChange(option.value);
    itemRefs.current[index]?.focus();
  }

  function onKeyDown(index: number, event: KeyboardEvent<HTMLButtonElement>) {
    const next = nextRadioIndex(index, options.length, event.key);
    if (next === null) return;
    event.preventDefault();
    choose(next);
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      data-slot="radio-group"
      data-theme={glass.theme}
      className={cn('space-y-1.5', className)}
    >
      {options.map((option, index) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            ref={(node) => {
              itemRefs.current[index] = node;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={index === tabIndex ? 0 : -1}
            disabled={disabled}
            onClick={() => onValueChange(option.value)}
            onPointerDown={() => {
              pressedIndexRef.current = index;
            }}
            onPointerUp={() => {
              pressedIndexRef.current = null;
            }}
            onPointerLeave={() => {
              pressedIndexRef.current = null;
            }}
            onPointerCancel={() => {
              pressedIndexRef.current = null;
            }}
            onKeyDown={(event) => onKeyDown(index, event)}
            className={cn(
              'flex min-h-10 w-full items-start gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
              checked
                ? 'border-primary/60 bg-card shadow-soft'
                : 'border-border/50 bg-card/40 hover:bg-secondary/60'
            )}
          >
            <GlassRadioDot
              checked={checked}
              pressed={() => pressedIndexRef.current === index}
              color={glass.accentColor}
            />
            <span className="min-w-0">
              <span className="block text-control font-medium text-foreground">{option.title}</span>
              {option.description ? (
                <span className="mt-0.5 block text-caption leading-relaxed text-muted-foreground">
                  {option.description}
                </span>
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}
