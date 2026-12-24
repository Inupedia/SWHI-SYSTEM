'use client';

import { useEffect, useId, useRef, useState, type ComponentProps } from 'react';
import { format, isValid, parseISO } from 'date-fns';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';

import { cn } from '../lib/cn';
import { today } from '../lib/date-utils';
import { PresetCalendar } from '../reui/preset-calendar';
import { Button } from './button';
import { useControlSize, type ControlSize } from './control-size';
import { Popover, PopoverContent, PopoverTrigger } from './popover';

export type DatePickerProps = Pick<
  ComponentProps<'input'>,
  'id' | 'name' | 'required' | 'disabled' | 'readOnly' | 'autoFocus' | 'className' | 'aria-label'
> & {
  type?: 'date' | 'month';
  value?: string;
  defaultValue?: string;
  min?: string;
  max?: string;
  /** Explicit control height (`md` = 40px, `lg` = 48px); inherits `ControlSizeContext` when omitted. */
  size?: ControlSize;
  onChange?: (value: string) => void;
};

function parsePickerDate(value: string | undefined) {
  if (!value) return undefined;
  const date = parseISO(value);
  return isValid(date) ? date : undefined;
}

export function DatePicker({
  type = 'date',
  value,
  defaultValue = '',
  onChange,
  min,
  max,
  id,
  name,
  required,
  disabled,
  readOnly,
  autoFocus,
  size,
  className,
  'aria-label': ariaLabel,
}: DatePickerProps) {
  const resolvedSize = useControlSize(size);
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const errorId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const raw = value ?? uncontrolledValue;
  const prevRawRef = useRef(raw);
  const selected = parsePickerDate(raw);
  const earliest = parsePickerDate(min);
  const latest = parsePickerDate(max);
  const isMonth = type === 'month';
  const placeholder = isMonth ? '选择月份' : '选择日期';
  const caption = selected && format(selected, isMonth ? 'yyyy-MM' : 'yyyy-MM-dd');

  useEffect(() => {
    if (prevRawRef.current !== raw) {
      prevRawRef.current = raw;
      setError('');
    }
  }, [raw]);

  function select(next: string) {
    if (value === undefined) setUncontrolledValue(next);
    onChange?.(next);
    setError('');
    setOpen(false);
  }

  function selectDate(date: Date) {
    select(format(date, isMonth ? 'yyyy-MM' : 'yyyy-MM-dd'));
  }

  return (
    <div
      data-slot="date-picker"
      data-control-size={resolvedSize}
      className={cn('relative min-w-0 max-sm:w-full', className)}
    >
      {/* Hidden native input preserves form submission and built-in date constraint validation. */}
      <input
        aria-hidden="true"
        tabIndex={-1}
        className="sr-only"
        type={type}
        name={name}
        required={required}
        disabled={disabled}
        readOnly={readOnly}
        min={min}
        max={max}
        value={raw}
        onChange={(event) => select(event.currentTarget.value)}
        onInvalid={(event) => {
          event.preventDefault();
          const input = event.currentTarget;
          const outOfRange = input.validity.rangeUnderflow || input.validity.rangeOverflow;
          setError(outOfRange ? `请选择有效范围内的${isMonth ? '月份' : '日期'}` : placeholder);
          const form = input.form;
          const firstInvalid = form?.querySelector(':invalid');
          if (!firstInvalid || firstInvalid === input) {
            triggerRef.current?.focus({ preventScroll: false });
          }
        }}
      />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            ref={triggerRef}
            type="button"
            id={id}
            variant="outline"
            size={resolvedSize}
            autoFocus={autoFocus}
            disabled={disabled || readOnly}
            aria-label={ariaLabel}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            className={cn(
              'w-full justify-between gap-2 px-4 text-left font-normal',
              !caption && 'text-muted-foreground',
              error && 'border-destructive'
            )}
          >
            <span className="truncate tabular">{caption || placeholder}</span>
            <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-auto max-w-[calc(100dvw-1.5rem)] p-0"
          aria-label={ariaLabel ?? placeholder}
        >
          {isMonth ? (
            <MonthGrid selected={selected} min={earliest} max={latest} onSelect={selectDate} />
          ) : (
            <PresetCalendar selected={selected} min={earliest} max={latest} onSelect={selectDate} />
          )}
          {raw && !required && (
            <div className="flex justify-end border-t border-border/70 p-2">
              <Button type="button" size="md" variant="ghost" onClick={() => select('')}>
                清除
              </Button>
            </div>
          )}
        </PopoverContent>
      </Popover>
      {error && (
        <p id={errorId} role="alert" className="app-view mt-1.5 text-supporting text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function MonthGrid({
  selected,
  min,
  max,
  onSelect,
}: {
  selected?: Date;
  min?: Date;
  max?: Date;
  onSelect: (date: Date) => void;
}) {
  const minYear = min?.getFullYear() ?? 1;
  const maxYear = max?.getFullYear() ?? 9999;
  const [year, setYear] = useState(() =>
    Math.min(maxYear, Math.max(minYear, (selected ?? parseISO(today())).getFullYear()))
  );

  return (
    <div className="w-72 max-w-full p-3">
      <div className="mb-2 flex items-center justify-between">
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="上一年"
          disabled={year <= minYear}
          onClick={() => setYear(year - 1)}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <span aria-live="polite" className="text-control font-medium">
          {year} 年
        </span>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="下一年"
          disabled={year >= maxYear}
          onClick={() => setYear(year + 1)}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {Array.from({ length: 12 }, (_, month) => {
          const date = parseISO(
            `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-01`
          );
          const active = selected?.getFullYear() === year && selected.getMonth() === month;
          return (
            <Button
              key={month}
              type="button"
              size="md"
              variant={active ? 'default' : 'ghost'}
              aria-pressed={active}
              disabled={(min && date < min) || (max && date > max)}
              onClick={() => onSelect(date)}
            >
              {month + 1} 月
            </Button>
          );
        })}
      </div>
    </div>
  );
}
