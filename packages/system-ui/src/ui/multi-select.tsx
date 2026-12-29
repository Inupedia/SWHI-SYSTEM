'use client';

import * as React from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

import { cn } from '../lib/cn';
import { Button } from './button';
import { useControlSize, type ControlSize } from './control-size';
import { Popover, PopoverContent, PopoverTrigger } from './popover';
import { ScrollArea } from './scroll-area';
import { ToneBadge, type Tone } from './tone-badge';

export interface MultiSelectOption {
  value: string;
  label: string;
  /** Compact label shown inside trigger chips (defaults to `label`). */
  chipLabel?: string;
  description?: string;
  /** Optional group heading (e.g. owning application name). */
  group?: string;
  /** Additional search keywords matched during filtering. */
  keywords?: readonly string[];
  badge?: {
    label: string;
    tone?: Tone;
  };
  disabled?: boolean;
}

export interface MultiSelectProps {
  options: readonly MultiSelectOption[];
  value: readonly string[];
  onValueChange: (next: string[]) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  ariaLabel?: string;
  size?: ControlSize;
  disabled?: boolean;
  searchable?: boolean;
  /** Show batch Select-All / Clear controls in the popover header (defaults to true when >= 4 options). */
  showBatchActions?: boolean;
  /** Use Radix modal Popover so RemoveScroll & DismissableLayer stack cleanly inside Dialog / Sheet (defaults to true). */
  modalPopover?: boolean;
  testId?: string;
  className?: string;
  contentClassName?: string;
}

const TRIGGER_MIN_HEIGHT_BY_SIZE: Record<ControlSize, string> = {
  xs: 'min-h-(--control-height-xs) rounded-sm py-0.5 text-control',
  sm: 'min-h-(--control-height-sm) rounded-md py-1 text-control',
  default: 'min-h-(--control-height) rounded-md py-1.5 text-control',
};

/**
 * Canonical shadcn/ui-pattern multi-select combobox built on Radix Popover (`modal={true}`).
 * Works identically on standalone pages and inside modal Radix `<Dialog>` / `<Sheet>` drawers,
 * with isolated wheel scrolling (`RemoveScroll` + `overscroll-contain` on the scroll viewport)
 * and full keyboard navigation (`ArrowUp` / `ArrowDown` / `Enter` / `Escape`).
 */
export function MultiSelect({
  options,
  value,
  onValueChange,
  placeholder = '请选择…',
  searchPlaceholder = '搜索选项…',
  emptyText = '未找到匹配的选项',
  ariaLabel,
  size,
  disabled = false,
  searchable = true,
  showBatchActions,
  modalPopover = true,
  testId,
  className,
  contentClassName,
}: MultiSelectProps) {
  const resolvedSize = useControlSize(size);
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [activeIndex, setActiveIndex] = React.useState(0);
  const searchInputRef = React.useRef<HTMLInputElement>(null);
  const optionRefs = React.useRef<Map<string, HTMLButtonElement>>(new Map());

  const selectedSet = React.useMemo(() => new Set(value), [value]);

  const optionByValue = React.useMemo(() => {
    const map = new Map<string, MultiSelectOption>();
    for (const opt of options) {
      map.set(opt.value, opt);
    }
    return map;
  }, [options]);

  const selectedOptions = React.useMemo(
    () =>
      value
        .map((val) => optionByValue.get(val))
        .filter((opt): opt is MultiSelectOption => Boolean(opt)),
    [optionByValue, value]
  );

  const filteredOptions = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [...options];
    return options.filter((opt) => {
      const haystack = [
        opt.label,
        opt.chipLabel ?? '',
        opt.description ?? '',
        opt.group ?? '',
        opt.value,
        ...(opt.keywords ?? []),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [options, query]);

  const groupedFiltered = React.useMemo(() => {
    const groups: Array<{ group: string | null; items: MultiSelectOption[] }> = [];
    const byGroup = new Map<string | null, MultiSelectOption[]>();
    for (const item of filteredOptions) {
      const key = item.group ?? null;
      let bucket = byGroup.get(key);
      if (!bucket) {
        bucket = [];
        byGroup.set(key, bucket);
        groups.push({ group: key, items: bucket });
      }
      bucket.push(item);
    }
    return groups;
  }, [filteredOptions]);

  const flatEnabledFiltered = React.useMemo(
    () => filteredOptions.filter((opt) => !opt.disabled),
    [filteredOptions]
  );

  React.useEffect(() => {
    if (!open) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  React.useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const toggleOption = React.useCallback(
    (targetValue: string) => {
      const targetOpt = optionByValue.get(targetValue);
      if (targetOpt?.disabled) return;
      if (selectedSet.has(targetValue)) {
        onValueChange(value.filter((v) => v !== targetValue));
      } else {
        onValueChange([...value, targetValue]);
      }
    },
    [onValueChange, optionByValue, selectedSet, value]
  );

  const handleSelectAllFiltered = () => {
    const nextSet = new Set(value);
    for (const opt of flatEnabledFiltered) {
      nextSet.add(opt.value);
    }
    onValueChange(Array.from(nextSet));
  };

  const handleClearAll = () => {
    onValueChange([]);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown') {
      if (flatEnabledFiltered.length === 0) return;
      e.preventDefault();
      const nextIdx = (activeIndex + 1) % flatEnabledFiltered.length;
      setActiveIndex(nextIdx);
      const nextItem = flatEnabledFiltered[nextIdx];
      if (nextItem) optionRefs.current.get(nextItem.value)?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'ArrowUp') {
      if (flatEnabledFiltered.length === 0) return;
      e.preventDefault();
      const nextIdx =
        (activeIndex - 1 + flatEnabledFiltered.length) % flatEnabledFiltered.length;
      setActiveIndex(nextIdx);
      const nextItem = flatEnabledFiltered[nextIdx];
      if (nextItem) optionRefs.current.get(nextItem.value)?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      const target = flatEnabledFiltered[activeIndex];
      if (target) {
        e.preventDefault();
        toggleOption(target.value);
      }
    } else if (e.key === 'Backspace' && !query && value.length > 0) {
      e.preventDefault();
      onValueChange(value.slice(0, -1));
    }
  };

  const resolvedShowBatch = showBatchActions ?? options.length >= 4;
  const activeOptionValue = flatEnabledFiltered[activeIndex]?.value ?? null;

  return (
    <Popover modal={modalPopover} open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel ?? placeholder}
          disabled={disabled}
          data-slot="multi-select-trigger"
          data-control-size={resolvedSize}
          data-testid={testId}
          className={cn(
            'flex w-full items-center justify-between gap-2 border border-input bg-card px-2.5 text-left transition-[border-color,box-shadow,background-color] hover:bg-surface-secondary/40 focus-visible:outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/15 disabled:cursor-not-allowed disabled:opacity-50',
            TRIGGER_MIN_HEIGHT_BY_SIZE[resolvedSize],
            open && 'border-ring ring-2 ring-ring/15',
            className
          )}
        >
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            {selectedOptions.length === 0 ? (
              <span className="truncate text-control text-muted-foreground">
                {placeholder}
              </span>
            ) : (
              selectedOptions.map((opt) => {
                const display = opt.chipLabel ?? opt.label;
                return (
                  <span
                    key={opt.value}
                    data-slot="multi-select-chip"
                    className="inline-flex h-6 max-w-full items-center gap-1 rounded-full bg-secondary pl-2.5 pr-1 text-caption font-medium text-secondary-foreground"
                  >
                    <span className="truncate">{display}</span>
                    <span
                      role="button"
                      tabIndex={disabled ? -1 : 0}
                      aria-label={`移除 ${display}`}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (!disabled) toggleOption(opt.value);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          e.stopPropagation();
                          if (!disabled) toggleOption(opt.value);
                        }
                      }}
                      className="inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted-foreground/20 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X className="size-3" aria-hidden="true" />
                    </span>
                  </span>
                );
              })
            )}
          </span>

          <span className="flex shrink-0 items-center gap-1 text-muted-foreground">
            {selectedOptions.length > 0 && !disabled ? (
              <span
                role="button"
                tabIndex={0}
                aria-label="清空全部已选项"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleClearAll();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.stopPropagation();
                    handleClearAll();
                  }
                }}
                className="inline-flex size-5 cursor-pointer items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-3.5" aria-hidden="true" />
              </span>
            ) : null}
            <ChevronDown
              className={cn(
                'size-4 shrink-0 opacity-60 transition-transform duration-150',
                open && 'rotate-180'
              )}
              aria-hidden="true"
            />
          </span>
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        sideOffset={6}
        data-testid={testId ? `${testId}-content` : undefined}
        onOpenAutoFocus={(e) => {
          if (searchable && searchInputRef.current) {
            e.preventDefault();
            searchInputRef.current.focus();
          }
        }}
        onWheel={(e) => {
          e.stopPropagation();
        }}
        className={cn(
          'w-[var(--radix-popover-trigger-width)] min-w-[16rem] max-w-[min(36rem,calc(100vw-2rem))] overflow-hidden p-0',
          contentClassName
        )}
      >
        {searchable ? (
          <div className="flex items-center gap-2 border-b border-border/75 px-3 py-2">
            <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              data-slot="multi-select-search"
              className="min-w-0 flex-1 bg-transparent text-control text-foreground outline-none placeholder:text-muted-foreground"
            />
            {query ? (
              <button
                type="button"
                aria-label="清空搜索词"
                onClick={() => {
                  setQuery('');
                  searchInputRef.current?.focus();
                }}
                className="inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ) : null}

        {resolvedShowBatch ? (
          <div className="flex items-center justify-between gap-2 border-b border-border/75 bg-muted/25 px-3 py-1.5 text-caption text-muted-foreground">
            <span className="tabular">
              已选 {selectedOptions.length} / {options.length} 项
            </span>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="xs"
                variant="ghost"
                disabled={flatEnabledFiltered.length === 0}
                onClick={handleSelectAllFiltered}
              >
                {query.trim() ? '全选匹配项' : '全选'}
              </Button>
              {value.length > 0 ? (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={handleClearAll}
                >
                  清空
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        <ScrollArea
          showProgress={false}
          viewportProps={{
            className: 'max-h-60 overscroll-contain',
          }}
        >
          {filteredOptions.length === 0 ? (
            <div className="px-3 py-6 text-center text-supporting text-muted-foreground">
              {emptyText}
            </div>
          ) : (
            <div
              role="listbox"
              aria-multiselectable="true"
              aria-label={ariaLabel ?? placeholder}
              className="space-y-1 p-1"
            >
              {groupedFiltered.map((section, sectionIdx) => (
                <div
                  key={section.group ?? `__ungrouped_${sectionIdx}`}
                  className="space-y-0.5"
                >
                  {section.group ? (
                    <div className="px-2.5 pt-1.5 pb-0.5 text-caption font-semibold text-muted-foreground">
                      {section.group}
                    </div>
                  ) : null}
                  {section.items.map((opt) => {
                    const isSelected = selectedSet.has(opt.value);
                    const isHighlighted = activeOptionValue === opt.value;
                    return (
                      <button
                        key={opt.value}
                        ref={(node) => {
                          if (node) optionRefs.current.set(opt.value, node);
                          else optionRefs.current.delete(opt.value);
                        }}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={opt.disabled}
                        data-testid={
                          testId ? `${testId}-option-${opt.value}` : undefined
                        }
                        onMouseEnter={() => {
                          const idx = flatEnabledFiltered.findIndex(
                            (item) => item.value === opt.value
                          );
                          if (idx !== -1 && idx !== activeIndex) setActiveIndex(idx);
                        }}
                        onClick={() => toggleOption(opt.value)}
                        className={cn(
                          'flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-control outline-none transition-colors disabled:pointer-events-none disabled:opacity-50',
                          isHighlighted
                            ? 'bg-accent text-accent-foreground'
                            : 'hover:bg-accent/60'
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-xs border transition-colors',
                            isSelected
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-input bg-card'
                          )}
                        >
                          {isSelected ? (
                            <Check className="size-3" strokeWidth={2.75} />
                          ) : null}
                        </span>

                        <span className="min-w-0 flex-1 space-y-0.5">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate font-medium text-foreground">
                              {opt.label}
                            </span>
                            {opt.badge ? (
                              <ToneBadge tone={opt.badge.tone ?? 'neutral'}>
                                {opt.badge.label}
                              </ToneBadge>
                            ) : null}
                          </span>
                          {opt.description ? (
                            <span className="line-clamp-1 block text-caption text-muted-foreground">
                              {opt.description}
                            </span>
                          ) : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
