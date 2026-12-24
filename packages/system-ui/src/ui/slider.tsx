'use client';

import * as React from 'react';

import { cn } from '../lib/cn';
import { useLiquidGlassTheme } from '../lib/liquid-glass-surface';
import { RangeSlider } from '#liquid-glass/controls/RangeSlider';

export interface SliderProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, 'defaultValue' | 'onChange'> {
  value?: number[];
  defaultValue?: number[];
  onValueChange?: (value: number[]) => void;
  onValueCommit?: (value: number[]) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  name?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  'aria-label'?: string;
  'aria-valuetext'?: string;
}

/**
 * Liquid Glass range slider powered by `bilalgursen/liquid-glass` WebGL2 engine.
 * Preserves Radix/SWHI `value: number[]` / `onValueChange: (values: number[]) => void` API.
 */
function Slider({
  className,
  defaultValue,
  value,
  onValueChange,
  onValueCommit,
  min = 0,
  max = 100,
  step = 1,
  disabled = false,
  name,
  size = 'md',
  'aria-label': ariaLabel,
  'aria-valuetext': ariaValueText,
  ...props
}: SliderProps) {
  const glass = useLiquidGlassTheme();
  const hostRef = React.useRef<HTMLDivElement | null>(null);
  const initialVal =
    Array.isArray(defaultValue) && defaultValue[0] !== undefined ? defaultValue[0] : min;
  const [uncontrolled, setUncontrolled] = React.useState(initialVal);
  const isControlled = Array.isArray(value) && value[0] !== undefined;
  const current = isControlled ? value[0]! : uncontrolled;

  const handleChange = React.useCallback(
    (next: number) => {
      if (!isControlled) setUncontrolled(next);
      onValueChange?.([next]);
      onValueCommit?.([next]);
    },
    [isControlled, onValueChange, onValueCommit]
  );

  // Sync accessible attributes onto the underlying UI SDK range input without rendering a duplicate visible label.
  React.useEffect(() => {
    const input = hostRef.current?.querySelector<HTMLElement>(
      'input[type="range"], [role="slider"]'
    );
    if (!input) return;
    if (ariaLabel) input.setAttribute('aria-label', ariaLabel);
    else input.removeAttribute('aria-label');
    if (ariaValueText) input.setAttribute('aria-valuetext', ariaValueText);
    else input.removeAttribute('aria-valuetext');
  }, [ariaLabel, ariaValueText]);

  return (
    <div
      ref={hostRef}
      data-slot="slider"
      data-disabled={disabled ? '' : undefined}
      className={cn(
        'relative flex w-full min-w-0 items-center select-none',
        disabled && 'pointer-events-none opacity-50',
        className
      )}
      {...props}
    >
      <div className="w-full min-w-0">
        <RangeSlider
          value={current}
          onChange={handleChange}
          min={min}
          max={max}
          step={step}
          name={name}
          label=""
          theme={glass.theme}
          color={glass.accentColor}
          size={size}
          startIcon="none"
          endIcon="none"
          showValue={false}
        />
      </div>
    </div>
  );
}

export { Slider };
