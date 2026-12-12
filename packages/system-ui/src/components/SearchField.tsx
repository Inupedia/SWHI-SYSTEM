import * as React from 'react';
import { Search, X } from 'lucide-react';
import { cn } from '../lib/cn.js';

export interface SearchFieldProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
}

export const SearchField = React.forwardRef<HTMLInputElement, SearchFieldProps>(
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
        className={cn(
          'flex items-center gap-2.5 rounded-xl border border-white/15 bg-black/25 px-3.5 py-2 text-white focus-within:border-white/35 focus-within:ring-2 focus-within:ring-primary/50',
          className
        )}
      >
        <Search className="h-4 w-4 shrink-0 text-white/65" aria-hidden="true" />
        <input
          ref={setRefs}
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full bg-transparent text-control text-white placeholder:text-white/50 focus:outline-none [&::-webkit-search-cancel-button]:appearance-none"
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
            className="rounded-full p-0.5 text-white/60 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }
);
SearchField.displayName = 'SearchField';
