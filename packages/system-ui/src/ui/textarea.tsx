'use client';

import * as React from 'react';

import { cn } from '../lib/cn';
import { LiquidGlassPaneLayer, useLiquidGlassTheme } from '../lib/liquid-glass-surface';
import { InsideInputGroupContext } from './input';

const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<'textarea'>>(
  ({ className, disabled, ...props }, ref) => {
    const insideGroup = React.useContext(InsideInputGroupContext);
    const glass = useLiquidGlassTheme();

    if (insideGroup || glass.isSolid) {
      return (
        <textarea
          disabled={disabled}
          className={cn(
            'flex min-h-24 w-full rounded-3xl border border-input aria-invalid:border-destructive aria-invalid:focus:border-destructive bg-card px-4 py-3 text-control max-sm:text-section-title shadow-none transition-[border-color,box-shadow,background-color] [field-sizing:content] placeholder:text-muted-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/20 focus:outline-none focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 supports-[field-sizing:content]:resize-none',
            className
          )}
          ref={ref}
          {...props}
        />
      );
    }

    const isInvalid = props['aria-invalid'] === true || props['aria-invalid'] === 'true';

    return (
      <div
        data-glass-host=""
        data-slot="textarea-glass"
        className={cn(
          'relative isolate flex min-h-24 w-full rounded-3xl border border-input bg-card/80 text-foreground shadow-soft transition-[border-color,box-shadow] focus-within:ring-2 focus-within:ring-ring/25 has-[textarea[aria-invalid=true]]:border-destructive',
          disabled && 'cursor-not-allowed opacity-50',
          className
        )}
      >
        <LiquidGlassPaneLayer kind="field" invalid={isInvalid} />
        <textarea
          disabled={disabled}
          className="relative z-10 min-h-24 w-full rounded-3xl bg-transparent px-4 py-3 text-control max-sm:text-section-title text-inherit [field-sizing:content] placeholder:text-muted-foreground outline-none aria-invalid:ring-1 aria-invalid:ring-inset aria-invalid:ring-destructive/85 disabled:cursor-not-allowed supports-[field-sizing:content]:resize-none"
          ref={ref}
          {...props}
        />
      </div>
    );
  }
);
Textarea.displayName = 'Textarea';

export { Textarea };
