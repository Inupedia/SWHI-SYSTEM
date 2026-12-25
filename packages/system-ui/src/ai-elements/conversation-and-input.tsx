import React, {
  createContext,
  forwardRef,
  memo,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { ArrowDown, ArrowUp, Bot, Loader2, Square } from 'lucide-react';
import { cn } from '../lib/cn';
import { AiBorderBeam } from '../magicui/border-beam';
import { Button, IconButton } from '../ui/button';
import { ScrollArea } from '../ui/scroll-area';

interface AiConversationContextValue {
  isAtBottom: boolean;
  scrollToBottom: (behavior?: ScrollBehavior) => void;
}

const AiConversationContext = createContext<AiConversationContextValue | null>(null);

export interface AiConversationHandle {
  scrollToBottom: (behavior?: ScrollBehavior) => void;
  isAtBottom: () => boolean;
}

export interface AiConversationProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Key identifying the active thread so initial mount jumps cleanly to bottom. */
  threadKey?: string | null;
  children: React.ReactNode;
}

/**
 * Adapted from Vercel shadcn AI Elements `<Conversation />` (Apache-2.0):
 * Uses ResizeObserver on the inner message stack to keep the viewport smoothly
 * pinned to the bottom while streaming tokens arrive, detaching automatically
 * whenever the user scrolls up to inspect earlier content.
 */
export const AiConversation = forwardRef<AiConversationHandle, AiConversationProps>(
  function AiConversation({ threadKey, className, children, ...props }, ref) {
    const scrollerRef = useRef<HTMLDivElement>(null);
    const innerRef = useRef<HTMLDivElement>(null);
    const atBottomRef = useRef(true);
    const [isAtBottom, setIsAtBottom] = useState(true);
    const lastThreadKeyRef = useRef<string | null | undefined>(undefined);

    const computeAtBottom = useCallback(() => {
      const el = scrollerRef.current;
      if (!el) return true;
      return el.scrollHeight - el.scrollTop - el.clientHeight < 56;
    }, []);

    const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
      const el = scrollerRef.current;
      if (!el) return;
      if (typeof el.scrollTo === 'function') {
        el.scrollTo({ top: el.scrollHeight, behavior });
      } else {
        el.scrollTop = el.scrollHeight;
      }
      atBottomRef.current = true;
      setIsAtBottom(true);
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        scrollToBottom,
        isAtBottom: () => atBottomRef.current,
      }),
      [scrollToBottom]
    );

    useLayoutEffect(() => {
      if (lastThreadKeyRef.current !== threadKey) {
        lastThreadKeyRef.current = threadKey;
        atBottomRef.current = true;
        setIsAtBottom(true);
        window.requestAnimationFrame(() => scrollToBottom('auto'));
      }
    }, [scrollToBottom, threadKey]);

    useEffect(() => {
      const inner = innerRef.current;
      if (!inner || typeof ResizeObserver === 'undefined') return undefined;
      const ro = new ResizeObserver(() => {
        if (atBottomRef.current) {
          const scroller = scrollerRef.current;
          if (scroller) {
            scroller.scrollTop = scroller.scrollHeight;
          }
        }
      });
      ro.observe(inner);
      return () => ro.disconnect();
    }, []);

    const handleScroll = () => {
      const near = computeAtBottom();
      if (near !== atBottomRef.current) {
        atBottomRef.current = near;
        setIsAtBottom(near);
      }
    };

    return (
      <AiConversationContext.Provider value={{ isAtBottom, scrollToBottom }}>
        <div className={cn('relative flex min-h-0 flex-1 flex-col', className)} {...props}>
          <ScrollArea
            className="min-h-0 flex-1"
            contentClassName="min-h-full"
            viewportProps={{
              ref: scrollerRef,
              role: 'log',
              'aria-live': 'polite',
              onScroll: handleScroll,
              className: 'overscroll-contain',
            }}
          >
            <div ref={innerRef} className="min-h-full">
              {children}
            </div>
          </ScrollArea>
          {!isAtBottom ? (
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => scrollToBottom('smooth')}
              className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 gap-1.5 rounded-full bg-popover/95 px-3.5 text-primary shadow-float"
            >
              <ArrowDown className="size-3.5" aria-hidden="true" />
              <span>回到底部</span>
            </Button>
          ) : null}
        </div>
      </AiConversationContext.Provider>
    );
  }
);

export function useOptionalAiConversation() {
  return useContext(AiConversationContext);
}

export interface AiConversationEmptyStateProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string;
  description?: string;
  icon?: React.ReactNode;
}

export const AiConversationEmptyState = memo(function AiConversationEmptyState({
  title,
  description,
  icon,
  className,
  children,
  ...props
}: AiConversationEmptyStateProps) {
  return (
    <div
      data-testid="ai-conversation-empty"
      className={cn(
        'mx-auto flex max-w-xl flex-1 flex-col items-center justify-center gap-4 px-6 py-12 text-center',
        className
      )}
      {...props}
    >
      <div className="flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/20">
        {icon ?? <Bot className="size-6" aria-hidden="true" />}
      </div>
      <div className="space-y-1">
        <h3 className="text-section-title font-semibold text-foreground">{title}</h3>
        {description ? (
          <p className="text-control text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {children}
    </div>
  );
});

export type AiPromptStreamStatus = 'ready' | 'submitted' | 'streaming';

export interface AiPromptInputProps extends Omit<React.HTMLAttributes<HTMLFormElement>, 'onSubmit'> {
  onSubmit: () => void;
  /** Illuminates perimeter AiBorderBeam when AI generation is active and no sub-card owns the focal beam. */
  beamActive?: boolean;
}

/**
 * Adapted from Vercel shadcn AI Elements `<PromptInput />` (Apache-2.0):
 * Rounded elevated composer card with auto-growing IME-safe textarea,
 * Enter-to-submit / Shift+Enter-newline, dynamic Send / Stop button, and focal BorderBeam.
 */
export const AiPromptInput = memo(function AiPromptInput({
  onSubmit,
  beamActive = false,
  className,
  children,
  ...props
}: AiPromptInputProps) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className={cn(
        'relative flex w-full flex-col overflow-hidden rounded-xl border border-input bg-card shadow-soft transition-colors focus-within:border-primary/55 focus-within:ring-2 focus-within:ring-primary/15',
        className
      )}
      {...props}
    >
      <AiBorderBeam active={beamActive} preset="composer" testId="ai-prompt-beam" />
      {children}
    </form>
  );
});

export interface AiPromptInputTextareaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange'> {
  value: string;
  onValueChange: (value: string) => void;
  onSubmit?: () => void;
  maxHeightPx?: number;
}

export const AiPromptInputTextarea = forwardRef<
  HTMLTextAreaElement,
  AiPromptInputTextareaProps
>(function AiPromptInputTextarea(
  { value, onValueChange, onSubmit, maxHeightPx = 180, className, onKeyDown, ...props },
  forwardedRef
) {
  const innerRef = useRef<HTMLTextAreaElement | null>(null);

  const syncHeight = useCallback(() => {
    const el = innerRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(maxHeightPx, Math.max(44, el.scrollHeight))}px`;
  }, [maxHeightPx]);

  useLayoutEffect(() => {
    syncHeight();
  }, [syncHeight, value]);

  return (
    <textarea
      ref={(node) => {
        innerRef.current = node;
        if (typeof forwardedRef === 'function') forwardedRef(node);
        else if (forwardedRef) forwardedRef.current = node;
      }}
      rows={1}
      value={value}
      onChange={(e) => onValueChange(e.target.value)}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.defaultPrevented) return;
        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          onSubmit?.();
        }
      }}
      className={cn(
        'w-full resize-none bg-transparent px-3.5 pt-3 pb-1.5 text-body leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    />
  );
});

export const AiPromptInputFooter = memo(function AiPromptInputFooter({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('flex items-center justify-between gap-2 px-2.5 pb-2 pt-1', className)}
      {...props}
    >
      {children}
    </div>
  );
});

export interface AiPromptInputSubmitProps {
  status?: AiPromptStreamStatus;
  canSubmit: boolean;
  onStop?: () => void;
  submitLabel?: string;
  stopLabel?: string;
}

export const AiPromptInputSubmit = memo(function AiPromptInputSubmit({
  status = 'ready',
  canSubmit,
  onStop,
  submitLabel = '发送消息',
  stopLabel = '停止生成',
}: AiPromptInputSubmitProps) {
  const isGenerating = status === 'streaming' || status === 'submitted';

  if (isGenerating && onStop) {
    return (
      <Button
        type="button"
        size="sm"
        variant="secondary"
        data-testid="ai-prompt-stop"
        tooltip={stopLabel}
        aria-label={stopLabel}
        onClick={onStop}
        className="gap-1.5 rounded-lg border border-border/80 px-3 text-foreground"
      >
        <Square className="size-3 fill-current text-destructive" aria-hidden="true" />
        <span>停止</span>
      </Button>
    );
  }

  return (
    <IconButton
      type="submit"
      size="sm"
      variant="default"
      data-testid="ai-prompt-submit"
      tooltip={submitLabel}
      aria-label={submitLabel}
      disabled={!canSubmit || isGenerating}
      className="rounded-lg"
    >
      {isGenerating ? (
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
      ) : (
        <ArrowUp className="size-4" aria-hidden="true" />
      )}
    </IconButton>
  );
});
