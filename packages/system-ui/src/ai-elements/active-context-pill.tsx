import React from 'react';
import type { SdkActiveBusinessContext } from '@swhi/system-contracts';
import { ArrowUpRight, Compass, Layers, Link2, X } from 'lucide-react';
import { cn } from '../lib/cn';
import { Button, IconButton } from '../ui/button';
import { ToneBadge } from '../ui/tone-badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';

export interface AiActiveContextPillProps {
  context: SdkActiveBusinessContext;
  onDismiss: () => void;
  /** Whether this context is currently attached to the next AI turn (defaults to true). */
  attached?: boolean;
  /** Re-attaches a dismissed active window context without requiring a window focus switch. */
  onReattach?: () => void;
  /** Jumps back to or focuses the source business application window. */
  onOpenSource?: (context: NonNullable<SdkActiveBusinessContext>) => void;
  className?: string;
}

export const AiActiveContextPill: React.FC<AiActiveContextPillProps> = ({
  context,
  onDismiss,
  attached = true,
  onReattach,
  onOpenSource,
  className,
}) => {
  if (!context) return null;
  const appLabel = context.appName || context.appId;
  const targetLabel = context.context.label || context.context.id;
  const selectedCount =
    Array.isArray(context.context.selectionIds) && context.context.selectionIds.length > 0
      ? context.context.selectionIds.length
      : typeof context.context.attributes?.selectedCount === 'number'
        ? context.context.attributes.selectedCount
        : 0;

  if (!attached) {
    if (!onReattach) return null;
    return (
      <div
        data-testid="ai-active-context-pill-detached"
        className={cn(
          'flex items-center justify-between gap-2 rounded-lg border border-dashed border-border/85 bg-muted/30 px-2.5 py-1 text-caption text-muted-foreground',
          className
        )}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <Link2 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="shrink-0">已暂停携带窗口上下文：</span>
          <span className="truncate font-medium text-foreground">
            {appLabel} · {targetLabel}
          </span>
        </div>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          data-testid="ai-active-context-pill-reattach"
          onClick={onReattach}
        >
          恢复关联
        </Button>
      </div>
    );
  }

  const summaryNode = (
    <>
      <span className="shrink-0 rounded border border-border/80 bg-background/85 px-1.5 py-0.5 font-medium text-foreground">
        {appLabel}
      </span>
      <span className="truncate font-medium text-foreground">{targetLabel}</span>
      {selectedCount > 0 ? (
        <ToneBadge tone="brand">已选 {selectedCount} 项</ToneBadge>
      ) : (
        <span className="hidden shrink-0 items-center gap-1 text-muted-foreground sm:inline-flex">
          <Compass className="size-3" aria-hidden="true" />
          <span>{context.context.type}</span>
        </span>
      )}
    </>
  );

  return (
    <div
      data-testid="ai-active-context-pill"
      className={cn(
        'flex items-center justify-between gap-2 rounded-lg border border-primary/25 bg-primary/[0.06] px-2.5 py-1.5 text-caption text-foreground',
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <Layers className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
        <span className="shrink-0 font-medium text-muted-foreground">携带工作区上下文：</span>
        {onOpenSource ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                data-testid="ai-active-context-pill-open"
                onClick={() => onOpenSource(context)}
                className="group inline-flex min-w-0 items-center gap-1.5 rounded-md px-1 py-0.5 text-left transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {summaryNode}
                <ArrowUpRight
                  className="size-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
                  aria-hidden="true"
                />
              </button>
            </TooltipTrigger>
            <TooltipContent>点击定位并切回该业务窗口</TooltipContent>
          </Tooltip>
        ) : (
          summaryNode
        )}
      </div>
      <IconButton
        type="button"
        size="xs"
        variant="ghost"
        data-testid="ai-active-context-pill-dismiss"
        aria-label="移除当前工作区上下文"
        tooltip="本次提问暂不携带该窗口上下文"
        onClick={onDismiss}
      >
        <X className="size-3.5" aria-hidden="true" />
      </IconButton>
    </div>
  );
};
