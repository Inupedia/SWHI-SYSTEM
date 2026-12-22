import * as React from 'react';
import { cn } from '../lib/cn';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';

/**
 * Split a filename or identifier into a shrinkable `head` and an unshrinkable `tail`
 * so CSS flexbox truncates in the middle while preserving file extensions (`.dwg`, `.pdf`)
 * and trailing version/index tokens (`_v3`, `(2)`).
 */
export function splitMiddleTruncate(
  text: string,
  tailChars?: number
): { head: string; tail: string } {
  const value = text ?? '';
  if (value.length <= 14) {
    return { head: value, tail: '' };
  }

  if (typeof tailChars === 'number' && tailChars > 0) {
    const safeTail = Math.min(tailChars, Math.floor(value.length * 0.45));
    if (safeTail <= 0) return { head: value, tail: '' };
    return {
      head: value.slice(0, value.length - safeTail),
      tail: value.slice(value.length - safeTail),
    };
  }

  const extMatch = value.match(/(\.[a-zA-Z0-9]{1,8})$/);
  if (extMatch) {
    const ext = extMatch[1]!;
    const stem = value.slice(0, value.length - ext.length);
    const keepStem = Math.min(5, Math.max(2, Math.floor(stem.length * 0.25)));
    if (stem.length <= keepStem + 4) {
      return { head: stem, tail: ext };
    }
    return {
      head: stem.slice(0, stem.length - keepStem),
      tail: stem.slice(stem.length - keepStem) + ext,
    };
  }

  const fallbackTail = Math.min(6, Math.floor(value.length * 0.35));
  return {
    head: value.slice(0, value.length - fallbackTail),
    tail: value.slice(value.length - fallbackTail),
  };
}

export interface MiddleTruncateProps extends Omit<React.HTMLAttributes<HTMLElement>, 'children'> {
  text: string;
  /** Optional explicit number of trailing characters to preserve. Defaults to smart extension/version tail. */
  tailChars?: number;
  /** Show a themed Tooltip when the text actually overflows its container (default: true). */
  showTooltip?: boolean;
  tooltipSide?: 'top' | 'right' | 'bottom' | 'left';
  as?: 'span' | 'div' | 'p';
}

export function MiddleTruncate({
  text,
  tailChars,
  showTooltip = true,
  tooltipSide = 'top',
  as: Comp = 'span',
  className,
  onPointerEnter,
  onFocus,
  ...props
}: MiddleTruncateProps) {
  const headRef = React.useRef<HTMLSpanElement | null>(null);
  const [overflowing, setOverflowing] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const { head, tail } = React.useMemo(() => splitMiddleTruncate(text, tailChars), [text, tailChars]);

  const measureOverflow = React.useCallback(() => {
    const el = headRef.current;
    if (!el) return false;
    const isClipped = el.scrollWidth > el.clientWidth + 1;
    setOverflowing(isClipped);
    return isClipped;
  }, []);

  const wantsBlockFlex = Boolean(className && /\bblock\b/.test(className));

  const node = (
    <Comp
      data-slot="middle-truncate"
      onPointerEnter={(e: React.PointerEvent<HTMLElement>) => {
        measureOverflow();
        onPointerEnter?.(e);
      }}
      onFocus={(e: React.FocusEvent<HTMLElement>) => {
        measureOverflow();
        onFocus?.(e);
      }}
      className={cn(
        className,
        wantsBlockFlex ? 'flex w-full' : 'inline-flex align-bottom',
        'max-w-full min-w-0 items-baseline overflow-hidden whitespace-nowrap'
      )}
      {...props}
    >
      <span ref={headRef} className="min-w-0 shrink truncate">
        {head}
      </span>
      {tail ? <span className="shrink-0 whitespace-pre">{tail}</span> : null}
    </Comp>
  );

  if (!showTooltip || !text) {
    return node;
  }

  return (
    <Tooltip
      open={open && overflowing}
      onOpenChange={(next) => {
        if (next) {
          const clipped = measureOverflow();
          setOpen(clipped);
        } else {
          setOpen(false);
        }
      }}
    >
      <TooltipTrigger asChild>{node}</TooltipTrigger>
      <TooltipContent side={tooltipSide} className="max-w-xs break-all">
        {text}
      </TooltipContent>
    </Tooltip>
  );
}
