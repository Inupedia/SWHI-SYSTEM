'use client';

import * as React from 'react';

import { cn } from '../lib/cn';
import { useLiquidGlassTheme } from '../lib/liquid-glass-surface';
import { Switch as LiquidGlassSwitch } from '#liquid-glass/controls/Switch';

export interface SwitchProps
  extends Omit<React.HTMLAttributes<HTMLSpanElement>, 'onChange' | 'defaultChecked'> {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  name?: string;
  required?: boolean;
  value?: string;
  size?: 'sm' | 'md' | 'lg';
  'aria-label'?: string;
  'aria-labelledby'?: string;
  'aria-describedby'?: string;
}

/**
 * Liquid Glass on/off switch powered by `bilalgursen/liquid-glass` WebGL2 engine.
 * Preserves Radix/SWHI `checked` / `defaultChecked` / `onCheckedChange` API.
 */
const Switch = React.forwardRef<HTMLSpanElement, SwitchProps>(
  (
    {
      checked,
      defaultChecked = false,
      onCheckedChange,
      disabled = false,
      name,
      size = 'md',
      className,
      id,
      'aria-label': ariaLabel,
      'aria-labelledby': ariaLabelledBy,
      'aria-describedby': ariaDescribedBy,
      ...rest
    },
    ref
  ) => {
    const glass = useLiquidGlassTheme();
    const [uncontrolled, setUncontrolled] = React.useState(defaultChecked);
    const isControlled = checked !== undefined;
    const value = isControlled ? checked : uncontrolled;
    const hostRef = React.useRef<HTMLSpanElement | null>(null);

    const setRefs = React.useCallback(
      (node: HTMLSpanElement | null) => {
        hostRef.current = node;
        if (typeof ref === 'function') ref(node);
        else if (ref) ref.current = node;
      },
      [ref]
    );

    const handleChange = React.useCallback(
      (next: boolean) => {
        if (!isControlled) setUncontrolled(next);
        onCheckedChange?.(next);
      },
      [isControlled, onCheckedChange]
    );

    // Sync accessible attributes onto the underlying UI SDK switch button element.
    React.useEffect(() => {
      const btn = hostRef.current?.querySelector<HTMLButtonElement>('[role="switch"]');
      if (!btn) return;
      if (id) btn.id = id;
      if (ariaLabel) btn.setAttribute('aria-label', ariaLabel);
      else btn.removeAttribute('aria-label');
      if (ariaLabelledBy) btn.setAttribute('aria-labelledby', ariaLabelledBy);
      else btn.removeAttribute('aria-labelledby');
      if (ariaDescribedBy) btn.setAttribute('aria-describedby', ariaDescribedBy);
      else btn.removeAttribute('aria-describedby');
    }, [id, ariaLabel, ariaLabelledBy, ariaDescribedBy]);

    return (
      <span
        ref={setRefs}
        data-slot="switch"
        data-state={value ? 'checked' : 'unchecked'}
        data-disabled={disabled ? '' : undefined}
        className={cn('inline-flex shrink-0 items-center', className)}
        {...rest}
      >
        <LiquidGlassSwitch
          checked={value}
          onChange={handleChange}
          label=""
          size={size}
          theme={glass.theme}
          color={glass.accentColor}
          disabled={disabled}
          name={name}
        />
      </span>
    );
  }
);
Switch.displayName = 'Switch';

export { Switch };
