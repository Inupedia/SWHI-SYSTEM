'use client';

import * as React from 'react';
import { cva } from 'class-variance-authority';

import { cn } from '../lib/cn';
import { LiquidGlassPaneLayer, useLiquidGlassTheme } from '../lib/liquid-glass-surface';
import { INPUT_SHAKE } from '#liquid-glass/glass-input';
import { useControlSize, type ControlSize } from './control-size';

export const InsideInputGroupContext = React.createContext(false);

const rawInputVariants = cva(
  'flex w-full rounded-full border border-input aria-invalid:border-destructive aria-invalid:focus:border-destructive bg-card/80 px-4 py-1 text-control max-sm:text-section-title shadow-none transition-[border-color,box-shadow,background-color] file:border-0 file:bg-transparent file:text-control file:font-medium file:text-foreground placeholder:text-muted-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/20 focus:outline-none focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
  {
    variants: {
      size: {
        md: 'h-(--control-height) rounded-full',
        lg: 'h-(--control-height-lg) rounded-full px-5',
      },
    },
    defaultVariants: {
      size: 'md',
    },
  }
);

export interface InputVariantOptions {
  size?: ControlSize | null;
  className?: string;
}

function inputVariants(options?: InputVariantOptions) {
  return rawInputVariants({ size: options?.size ?? undefined, className: options?.className });
}

export interface InputProps extends Omit<React.ComponentProps<'input'>, 'size'> {
  /** Explicit control height (`md` = 40px, `lg` = 48px); inherits `ControlSizeContext` when omitted. */
  size?: ControlSize;
  /** Native HTML `size` attribute (character width). */
  htmlSize?: number;
}

function useInvalidShake(
  hostRef: React.RefObject<HTMLElement | null>,
  inputRef: React.RefObject<HTMLInputElement | null>
) {
  React.useEffect(() => {
    const host = hostRef.current;
    const input = inputRef.current;
    if (!host || !input) return;
    const prefersReduced = () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let running: Animation | undefined;
    const play = () => {
      if (prefersReduced() || typeof host.animate !== 'function') return;
      if (running?.playState === 'running' && Number(running.currentTime ?? 0) < 60) return;
      running?.cancel();
      running = host.animate(
        INPUT_SHAKE.x.map((x) => ({ transform: `translateX(${x}px)`, easing: INPUT_SHAKE.ease })),
        { duration: INPUT_SHAKE.ms }
      );
    };
    let wasInvalid = input.getAttribute('aria-invalid') === 'true';
    const observer =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            const nowInvalid = input.getAttribute('aria-invalid') === 'true';
            if (nowInvalid && !wasInvalid) play();
            wasInvalid = nowInvalid;
          })
        : null;
    observer?.observe(input, { attributes: true, attributeFilter: ['aria-invalid'] });
    input.addEventListener('invalid', play);
    return () => {
      observer?.disconnect();
      input.removeEventListener('invalid', play);
      running?.cancel();
    };
  }, [hostRef, inputRef]);
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, size, htmlSize, disabled, ...props }, forwardedRef) => {
    const insideGroup = React.useContext(InsideInputGroupContext);
    const glass = useLiquidGlassTheme();
    const resolvedSize = useControlSize(size);
    const hostRef = React.useRef<HTMLDivElement | null>(null);
    const innerRef = React.useRef<HTMLInputElement | null>(null);

    const setRefs = React.useCallback(
      (node: HTMLInputElement | null) => {
        innerRef.current = node;
        if (typeof forwardedRef === 'function') forwardedRef(node);
        else if (forwardedRef) forwardedRef.current = node;
      },
      [forwardedRef]
    );

    useInvalidShake(hostRef, innerRef);

    // Inside InputGroup or solid mode / hidden file inputs: render plain input (no double glass).
    if (insideGroup || type === 'hidden' || glass.isSolid) {
      return (
        <input
          type={type}
          size={htmlSize}
          disabled={disabled}
          data-slot="input"
          data-control-size={resolvedSize}
          className={cn(inputVariants({ size: resolvedSize }), className)}
          ref={setRefs}
          {...props}
        />
      );
    }

    const isInvalid = props['aria-invalid'] === true || props['aria-invalid'] === 'true';

    return (
      <div
        ref={hostRef}
        data-glass-host=""
        data-slot="input-glass"
        data-control-size={resolvedSize}
        className={cn(
          'relative isolate flex w-full items-center rounded-full border border-input bg-card/80 text-foreground shadow-soft transition-[border-color,box-shadow] focus-within:ring-2 focus-within:ring-ring/30 has-[input[aria-invalid=true]]:border-destructive',
          resolvedSize === 'lg' ? 'h-(--control-height-lg)' : 'h-(--control-height)',
          disabled && 'cursor-not-allowed opacity-50',
          className
        )}
      >
        <LiquidGlassPaneLayer kind="field" invalid={isInvalid} />
        <input
          type={type}
          size={htmlSize}
          disabled={disabled}
          data-slot="input"
          data-control-size={resolvedSize}
          className={cn(
            'relative z-10 h-full w-full min-w-0 rounded-full bg-transparent text-control max-sm:text-section-title text-inherit outline-none placeholder:text-muted-foreground aria-invalid:ring-1 aria-invalid:ring-inset aria-invalid:ring-destructive/85 file:border-0 file:bg-transparent file:text-control file:font-medium file:text-foreground disabled:cursor-not-allowed',
            resolvedSize === 'lg' ? 'px-5' : 'px-4'
          )}
          ref={setRefs}
          {...props}
        />
      </div>
    );
  }
);
Input.displayName = 'Input';

export { Input, inputVariants };
