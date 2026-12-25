import React, {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Brain, ChevronDown } from 'lucide-react';
import { cn } from '../lib/cn';
import { AiBorderBeam } from '../magicui/border-beam';
import { useEffectiveReduceMotion } from '../provider';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../ui/collapsible';

export interface AiShimmerProps extends React.HTMLAttributes<HTMLSpanElement> {
  children: React.ReactNode;
  active?: boolean;
}

/**
 * Subtle text shimmer for active AI thinking / tool execution states.
 * Respects SWHI reduced-motion preferences automatically.
 */
export const AiShimmer = memo(function AiShimmer({
  children,
  active = true,
  className,
  ...props
}: AiShimmerProps) {
  const reduceMotion = useEffectiveReduceMotion();

  if (!active || reduceMotion) {
    return (
      <span className={cn('font-medium text-primary', className)} {...props}>
        {children}
      </span>
    );
  }

  return (
    <span
      className={cn(
        'inline-block animate-pulse font-medium text-primary',
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
});

interface AiReasoningContextValue {
  isStreaming: boolean;
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  durationSeconds: number | undefined;
}

const AiReasoningContext = createContext<AiReasoningContextValue | null>(null);

export function useAiReasoningContext(): AiReasoningContextValue {
  const ctx = useContext(AiReasoningContext);
  if (!ctx) {
    throw new Error('AiReasoning sub-components must be rendered inside <AiReasoning>');
  }
  return ctx;
}

export interface AiReasoningProps {
  isStreaming?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  durationSeconds?: number;
  className?: string;
  children: React.ReactNode;
}

const AUTO_COLLAPSE_DELAY_MS = 900;

/**
 * Adapted from Vercel shadcn AI Elements `<Reasoning />` (Apache-2.0):
 * - Auto-opens while chain-of-thought is streaming and ticks elapsed seconds live.
 * - Auto-collapses 900ms after reasoning finishes (unless manually toggled by the user).
 */
export const AiReasoning = memo(function AiReasoning({
  isStreaming = false,
  open: controlledOpen,
  defaultOpen = true,
  onOpenChange,
  durationSeconds: durationProp,
  className,
  children,
}: AiReasoningProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isOpen = controlledOpen !== undefined ? controlledOpen : uncontrolledOpen;
  const userToggledRef = useRef(false);
  const hasAutoClosedRef = useRef(false);
  const wasStreamingRef = useRef(isStreaming);
  const startedAtRef = useRef<number | null>(isStreaming ? Date.now() : null);
  const [measuredSeconds, setMeasuredSeconds] = useState<number | undefined>(durationProp);

  const setIsOpen = useCallback(
    (next: boolean) => {
      if (controlledOpen === undefined) {
        setUncontrolledOpen(next);
      }
      onOpenChange?.(next);
    },
    [controlledOpen, onOpenChange]
  );

  useEffect(() => {
    if (durationProp !== undefined) {
      setMeasuredSeconds(durationProp);
    }
  }, [durationProp]);

  useEffect(() => {
    if (isStreaming) {
      wasStreamingRef.current = true;
      hasAutoClosedRef.current = false;
      if (startedAtRef.current === null) {
        startedAtRef.current = Date.now();
      }
      if (!userToggledRef.current) {
        setIsOpen(true);
      }
      const tick = () => {
        if (startedAtRef.current !== null) {
          setMeasuredSeconds(Math.max(1, Math.ceil((Date.now() - startedAtRef.current) / 1000)));
        }
      };
      tick();
      const timer = window.setInterval(tick, 1000);
      return () => window.clearInterval(timer);
    }

    if (startedAtRef.current !== null) {
      setMeasuredSeconds(Math.max(1, Math.ceil((Date.now() - startedAtRef.current) / 1000)));
      startedAtRef.current = null;
    }
    return undefined;
  }, [isStreaming, setIsOpen]);

  useEffect(() => {
    if (
      wasStreamingRef.current &&
      !isStreaming &&
      isOpen &&
      !hasAutoClosedRef.current &&
      !userToggledRef.current
    ) {
      const timer = window.setTimeout(() => {
        setIsOpen(false);
        hasAutoClosedRef.current = true;
      }, AUTO_COLLAPSE_DELAY_MS);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [isOpen, isStreaming, setIsOpen]);

  const handleOpenChange = (next: boolean) => {
    userToggledRef.current = true;
    setIsOpen(next);
  };

  return (
    <AiReasoningContext.Provider
      value={{
        isStreaming,
        isOpen,
        setIsOpen,
        durationSeconds: durationProp ?? measuredSeconds,
      }}
    >
      <Collapsible
        open={isOpen}
        onOpenChange={handleOpenChange}
        data-testid="ai-reasoning"
        className={cn(
          'relative w-full overflow-hidden rounded-lg border border-border/75 bg-muted/35 px-3 py-2',
          className
        )}
      >
        <AiBorderBeam active={isStreaming} preset="card" testId="ai-reasoning-beam" />
        {children}
      </Collapsible>
    </AiReasoningContext.Provider>
  );
});

export interface AiReasoningTriggerProps
  extends React.ComponentPropsWithoutRef<typeof CollapsibleTrigger> {
  label?: React.ReactNode;
}

export const AiReasoningTrigger = memo(function AiReasoningTrigger({
  label,
  className,
  children,
  ...props
}: AiReasoningTriggerProps) {
  const { isStreaming, isOpen, durationSeconds } = useAiReasoningContext();

  const defaultSummary = isStreaming ? (
    <AiShimmer>
      正在深度思考{durationSeconds ? ` · ${durationSeconds}s` : '…'}
    </AiShimmer>
  ) : durationSeconds !== undefined ? (
    <span className="tabular">已深度思考 {durationSeconds} 秒</span>
  ) : (
    <span>思考过程</span>
  );

  return (
    <CollapsibleTrigger
      type="button"
      data-ui-surface="custom-trigger"
      className={cn(
        'flex w-full items-center justify-between gap-2 text-left text-supporting text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-sm',
        className
      )}
      {...props}
    >
      {children ?? (
        <>
          <span className="inline-flex min-w-0 items-center gap-2">
            <Brain
              className={cn('size-3.5 shrink-0', isStreaming ? 'text-primary' : 'text-muted-foreground')}
              aria-hidden="true"
            />
            <span className="truncate">{label ?? defaultSummary}</span>
          </span>
          <ChevronDown
            className={cn(
              'size-3.5 shrink-0 text-muted-foreground transition-transform duration-150',
              isOpen ? 'rotate-180' : 'rotate-0'
            )}
            aria-hidden="true"
          />
        </>
      )}
    </CollapsibleTrigger>
  );
});

export interface AiReasoningContentProps
  extends React.ComponentPropsWithoutRef<typeof CollapsibleContent> {
  children: React.ReactNode;
}

export const AiReasoningContent = memo(function AiReasoningContent({
  className,
  children,
  ...props
}: AiReasoningContentProps) {
  return (
    <CollapsibleContent
      className={cn(
        'mt-2 border-l-2 border-primary/25 pl-3 text-supporting leading-relaxed text-muted-foreground whitespace-pre-wrap [overflow-wrap:anywhere]',
        className
      )}
      {...props}
    >
      {children}
    </CollapsibleContent>
  );
});
