'use client';

import * as React from 'react';
import { Checkbox as UiCheckbox } from '@ui-sdk/react/checkbox';

import { cn } from '../lib/cn';
import { useLiquidGlassTheme } from '../lib/liquid-glass-surface';
import { useGlassCap } from '#liquid-glass/controls/Checkbox';
import { focusRing } from '#liquid-glass/controls/shared';

export type CheckedState = boolean | 'indeterminate';

export interface CheckboxProps
  extends Omit<
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    'checked' | 'defaultChecked' | 'onChange' | 'value'
  > {
  checked?: CheckedState;
  defaultChecked?: CheckedState;
  onCheckedChange?(checked: CheckedState): void;
  size?: 'sm' | 'md' | 'lg';
  shape?: 'rounded' | 'circle';
  name?: string;
  value?: string;
}

const BOX_SIZES = { sm: 18, md: 22, lg: 26 } as const;

/**
 * Liquid Glass checkbox powered by `bilalgursen/liquid-glass` `useGlassCap` WebGL2 lens
 * and `@ui-sdk/react/checkbox`. Supports boolean and `'indeterminate'` states.
 */
const Checkbox = React.forwardRef<HTMLButtonElement, CheckboxProps>(
  (
    {
      checked,
      defaultChecked = false,
      onCheckedChange,
      disabled = false,
      name,
      size = 'md',
      shape = 'rounded',
      className,
      onPointerDown,
      onPointerUp,
      onPointerLeave,
      onPointerCancel,
      ...props
    },
    ref
  ) => {
    const glass = useLiquidGlassTheme();
    const [uncontrolled, setUncontrolled] = React.useState<CheckedState>(defaultChecked);
    const isControlled = checked !== undefined;
    const state = isControlled ? checked : uncontrolled;
    const isChecked = state === true;
    const isIndeterminate = state === 'indeterminate';
    const filled = isChecked || isIndeterminate;
    const pressedRef = React.useRef(false);
    const box = BOX_SIZES[size];
    const radius = shape === 'circle' ? 50 : 30;

    const canvas = useGlassCap({
      box,
      radius,
      on: filled,
      pressed: () => pressedRef.current,
      swell: 1.18,
      color: glass.accentColor,
      drawMark(ctx, progress, cx, cy, b) {
        ctx.save();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = b * 0.13;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (isIndeterminate) {
          const half = b * 0.24 * progress;
          ctx.beginPath();
          ctx.moveTo(cx - half, cy);
          ctx.lineTo(cx + half, cy);
          ctx.stroke();
        } else {
          const p0x = cx - b * 0.27;
          const p0y = cy + b * 0.02;
          const p1x = cx - b * 0.08;
          const p1y = cy + b * 0.2;
          const p2x = cx + b * 0.29;
          const p2y = cy - b * 0.2;
          const l1 = Math.hypot(p1x - p0x, p1y - p0y);
          const l2 = Math.hypot(p2x - p1x, p2y - p1y);
          ctx.setLineDash([l1 + l2, l1 + l2]);
          ctx.lineDashOffset = (l1 + l2) * (1 - progress);
          ctx.beginPath();
          ctx.moveTo(p0x, p0y);
          ctx.lineTo(p1x, p1y);
          ctx.lineTo(p2x, p2y);
          ctx.stroke();
        }
        ctx.restore();
      },
      mark: isIndeterminate ? (
        <svg viewBox="0 0 100 100" fill="none" stroke="#ffffff" strokeWidth="13" strokeLinecap="round" className="absolute -inset-px">
          <path d="M26 50H74" />
        </svg>
      ) : (
        <svg viewBox="0 0 100 100" fill="none" stroke="#ffffff" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" className="absolute -inset-px">
          <path d="M23 52 42 70 79 30" />
        </svg>
      ),
    });

    const handleCheckedChange = React.useCallback(
      (next: boolean | 'indeterminate') => {
        const normalized: CheckedState = next === 'indeterminate' ? 'indeterminate' : next === true;
        if (!isControlled) setUncontrolled(normalized);
        onCheckedChange?.(normalized);
      },
      [isControlled, onCheckedChange]
    );

    return (
      <UiCheckbox
        ref={ref}
        data-slot="checkbox"
        data-theme={glass.theme}
        data-state={isIndeterminate ? 'indeterminate' : isChecked ? 'checked' : 'unchecked'}
        checked={isIndeterminate ? 'indeterminate' : isChecked}
        onCheckedChange={handleCheckedChange}
        disabled={disabled}
        name={name}
        onPointerDown={(e) => {
          pressedRef.current = true;
          onPointerDown?.(e);
        }}
        onPointerUp={(e) => {
          pressedRef.current = false;
          onPointerUp?.(e);
        }}
        onPointerLeave={(e) => {
          pressedRef.current = false;
          onPointerLeave?.(e);
        }}
        onPointerCancel={(e) => {
          pressedRef.current = false;
          onPointerCancel?.(e);
        }}
        className={cn(
          'relative inline-flex shrink-0 cursor-pointer items-center justify-center align-middle disabled:cursor-not-allowed disabled:opacity-40',
          focusRing,
          className
        )}
        style={{ width: box, height: box, borderRadius: shape === 'circle' ? box / 2 : box * 0.3 }}
        {...props}
      >
        {canvas}
      </UiCheckbox>
    );
  }
);
Checkbox.displayName = 'Checkbox';

export { Checkbox };
