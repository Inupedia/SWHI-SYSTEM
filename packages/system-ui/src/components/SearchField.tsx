import * as React from 'react';
import { Search, X } from 'lucide-react';
import { cn } from '../lib/cn.js';

export interface GlassSearchFieldProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
}

/**
 * Dark-wallpaper frosted-glass search field exclusively for `apps/system` desktop overlays
 * (Launchpad / Spotlight). DO NOT use in business apps or light/dark workspace surfaces —
 * white text becomes illegible on light canvases. Use `SearchInput` instead.
 */
export const GlassSearchField = React.forwardRef<HTMLInputElement, GlassSearchFieldProps>(
  ({ value, onChange, onClear, className, placeholder = '搜索…', ...props }, forwardedRef) => {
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
        data-slot="glass-search-field"
        className={cn(
          'flex items-center gap-2.5 rounded-full border border-white/20 bg-white/12 px-4 py-2 text-white shadow-soft backdrop-blur-md transition-[border-color,background-color] focus-within:border-white/40 focus-within:bg-white/16 focus-within:ring-2 focus-within:ring-white/30',
          className
        )}
      >
        <Search className="h-4 w-4 shrink-0 text-white/75" aria-hidden="true" />
        <input
          ref={setRefs}
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full bg-transparent text-control text-white placeholder:text-white/65 focus:outline-none [&::-webkit-search-cancel-button]:appearance-none"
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
            className="touch-target rounded-full p-0.5 text-white/70 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }
);
GlassSearchField.displayName = 'GlassSearchField';

/**
 * @deprecated Dark-wallpaper frosted-glass search box for `apps/system` Launchpad only.
 * DO NOT use in business apps — white text is unreadable on light canvases.
 * Use `SearchInput` for business apps, or `GlassSearchField` for desktop overlays.
 */
export type SearchFieldProps = GlassSearchFieldProps;

/**
 * @deprecated Dark-wallpaper frosted-glass search box for `apps/system` Launchpad only.
 * DO NOT use in business apps — white text is unreadable on light canvases.
 * Use `SearchInput` for business apps, or `GlassSearchField` for desktop overlays.
 */
export const SearchField = GlassSearchField;
