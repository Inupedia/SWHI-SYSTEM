'use client';

import * as React from 'react';
import { Search, X } from 'lucide-react';

import { cn } from '../lib/cn';
import { LiquidGlassPaneLayer } from '../lib/liquid-glass-surface';
import { useControlSize, type ControlSize } from '../ui/control-size';

export interface GlassSearchFieldProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'size'> {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  size?: ControlSize;
}

/**
 * Desktop-wallpaper Liquid Glass search pill exclusively for `apps/system` overlays
 * (Launchpad / Spotlight). Powered by `bilalgursen/liquid-glass` `GlassLayer`.
 * Business apps must use `SearchInput` instead.
 */
export const GlassSearchField = React.forwardRef<HTMLInputElement, GlassSearchFieldProps>(
  ({ value, onChange, onClear, size, className, placeholder = '搜索…', ...props }, forwardedRef) => {
    const resolvedSize = useControlSize(size, 'lg');
    const innerRef = React.useRef<HTMLInputElement>(null);
    const setRefs = React.useCallback(
      (node: HTMLInputElement | null) => {
        innerRef.current = node;
        if (typeof forwardedRef === 'function') forwardedRef(node);
        else if (forwardedRef) forwardedRef.current = node;
      },
      [forwardedRef]
    );
    return (
      <div
        data-glass-host=""
        data-slot="glass-search-field"
        data-control-size={resolvedSize}
        className={cn(
          'relative isolate flex items-center gap-2.5 rounded-full border border-white/25 bg-white/15 px-4 text-white shadow-soft transition-[border-color,background-color] focus-within:ring-2 focus-within:ring-white/35',
          resolvedSize === 'lg' ? 'h-(--control-height-lg)' : 'h-(--control-height)',
          className
        )}
      >
        <LiquidGlassPaneLayer kind="field" surface="liquid" />
        <Search className="relative z-10 h-4 w-4 shrink-0 text-white/80" aria-hidden="true" />
        <input
          ref={setRefs}
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="relative z-10 h-full w-full bg-transparent text-control text-white placeholder:text-white/70 focus:outline-none [&::-webkit-search-cancel-button]:appearance-none"
          {...props}
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              onClear?.();
              innerRef.current?.focus();
            }}
            aria-label="清空搜索"
            className="touch-target relative z-10 inline-flex size-7 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }
);
GlassSearchField.displayName = 'GlassSearchField';
