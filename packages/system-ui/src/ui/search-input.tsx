import * as React from 'react';
import { Search, X } from 'lucide-react';

import { cn } from '../lib/cn';
import { useControlSize, type ControlSize } from './control-size';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from './input-group';
import { Kbd } from './kbd';

export interface SearchInputProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    'size' | 'onChange' | 'onSubmit' | 'value' | 'defaultValue'
  > {
  /** Controlled search value. */
  value?: string;
  /** Initial value when uncontrolled. */
  defaultValue?: string;
  /** Called with the updated string value on every change or clear. */
  onChange?: (value: string) => void;
  /** Alias for `onChange` matching Radix/SWHI value-change conventions. */
  onValueChange?: (value: string) => void;
  /** Called when Enter is pressed outside IME composition. */
  onSubmit?: (value: string) => void;
  /** Called after the clear button or Escape clears the query. */
  onClear?: () => void;
  /** Show an inline clear button whenever the input is non-empty (default: `true`). */
  clearable?: boolean;
  /** Accessible label for the inline clear button (default: `'清空搜索'`). */
  clearLabel?: string;
  /** Optional keyboard shortcut hint badge shown when empty (e.g. `'/'`). */
  shortcut?: string;
  /** Explicit control height; inherits `ControlSizeContext` when omitted. */
  size?: ControlSize;
  /** Extra classes applied to the inner `<input>` element. */
  inputClassName?: string;
}

/**
 * Standard business search input built on `InputGroup`.
 *
 * Automatically inherits toolbar density via `ControlSizeContext` (`32px / 36px / 40px`)
 * and maintains WCAG AA contrast across light and dark themes.
 * Always use this (not `GlassSearchField`) inside business apps.
 */
export const SearchInput = React.forwardRef<HTMLInputElement, SearchInputProps>(
  (
    {
      value,
      defaultValue = '',
      onChange,
      onValueChange,
      onSubmit,
      onClear,
      placeholder = '搜索…',
      clearable = true,
      clearLabel = '清空搜索',
      shortcut,
      size,
      disabled,
      className,
      inputClassName,
      onKeyDown,
      'aria-label': ariaLabel,
      ...props
    },
    forwardedRef
  ) => {
    const resolvedSize = useControlSize(size);
    const [uncontrolledValue, setUncontrolledValue] = React.useState(defaultValue);
    const committedValue = value !== undefined ? value : uncontrolledValue;
    const [draftValue, setDraftValue] = React.useState(committedValue);
    const composingRef = React.useRef(false);
    const innerRef = React.useRef<HTMLInputElement>(null);

    React.useEffect(() => {
      if (!composingRef.current) setDraftValue(committedValue);
    }, [committedValue]);

    const setRefs = React.useCallback(
      (node: HTMLInputElement | null) => {
        innerRef.current = node;
        if (typeof forwardedRef === 'function') forwardedRef(node);
        else if (forwardedRef) forwardedRef.current = node;
      },
      [forwardedRef]
    );

    const emitChange = React.useCallback(
      (next: string) => {
        if (value === undefined) {
          setUncontrolledValue(next);
        }
        onChange?.(next);
        onValueChange?.(next);
      },
      [value, onChange, onValueChange]
    );

    const handleClear = React.useCallback(() => {
      composingRef.current = false;
      setDraftValue('');
      emitChange('');
      onClear?.();
      innerRef.current?.focus();
    }, [emitChange, onClear]);

    return (
      <InputGroup
        size={resolvedSize}
        data-search-input=""
        data-disabled={disabled ? 'true' : undefined}
        className={cn('min-w-0 bg-card shadow-none', className)}
      >
        <InputGroupAddon>
          <Search aria-hidden="true" className="text-muted-foreground" />
        </InputGroupAddon>
        <InputGroupInput
          ref={setRefs}
          type="search"
          value={draftValue}
          disabled={disabled}
          placeholder={placeholder}
          aria-label={ariaLabel ?? placeholder}
          aria-keyshortcuts={shortcut}
          onCompositionStart={() => {
            composingRef.current = true;
          }}
          onCompositionEnd={(event) => {
            composingRef.current = false;
            const next = event.currentTarget.value;
            setDraftValue(next);
            emitChange(next);
          }}
          onChange={(event) => {
            const next = event.target.value;
            setDraftValue(next);
            if (composingRef.current || ('isComposing' in event.nativeEvent && event.nativeEvent.isComposing)) return;
            emitChange(next);
          }}
          onKeyDown={(event) => {
            onKeyDown?.(event);
            if (event.defaultPrevented || event.nativeEvent.isComposing || event.keyCode === 229) {
              return;
            }
            if (event.key === 'Enter' && onSubmit) {
              event.preventDefault();
              onSubmit(draftValue);
              return;
            }
            if (event.key === 'Escape' && clearable && draftValue) {
              event.preventDefault();
              handleClear();
            }
          }}
          className={cn(
            'min-w-0 text-foreground placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none',
            inputClassName
          )}
          {...props}
        />
        {clearable && draftValue && !disabled ? (
          <InputGroupAddon align="inline-end">
            <InputGroupButton size="icon-xs" aria-label={clearLabel} onClick={handleClear}>
              <X aria-hidden="true" />
            </InputGroupButton>
          </InputGroupAddon>
        ) : shortcut ? (
          <InputGroupAddon align="inline-end" className="pointer-events-none">
            <Kbd>{shortcut}</Kbd>
          </InputGroupAddon>
        ) : null}
      </InputGroup>
    );
  }
);
SearchInput.displayName = 'SearchInput';
