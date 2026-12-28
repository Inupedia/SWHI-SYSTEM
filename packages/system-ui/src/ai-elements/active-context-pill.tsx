import React from 'react';
import type { SdkActiveBusinessContext } from '@swhi/system-contracts';
import { Compass, Layers, X } from 'lucide-react';
import { cn } from '../lib/cn';
import { ToneBadge } from '../ui/tone-badge';

export interface AiActiveContextPillProps {
  context: SdkActiveBusinessContext;
  onDismiss: () => void;
  className?: string;
}

export const AiActiveContextPill: React.FC<AiActiveContextPillProps> = ({
  context,
  onDismiss,
  className,
}) => {
  if (!context) return null;
  const selectedCount =
    Array.isArray(context.context.selectionIds) && context.context.selectionIds.length > 0
      ? context.context.selectionIds.length
      : typeof context.context.attributes?.selectedCount === 'number'
        ? context.context.attributes.selectedCount
        : 0;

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
        <span className="shrink-0 rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-medium text-foreground">
          {context.appName || context.appId}
        </span>
        <span className="truncate font-medium text-foreground">
          {context.context.label || context.context.id}
        </span>
        {selectedCount > 0 ? (
          <ToneBadge tone="brand">已选 {selectedCount} 项</ToneBadge>
        ) : (
          <span className="hidden items-center gap-1 text-muted-foreground sm:inline-flex">
            <Compass className="size-3" aria-hidden="true" />
            <span>{context.context.type}</span>
          </span>
        )}
      </div>
      <button
        type="button"
        data-testid="ai-active-context-pill-dismiss"
        aria-label="移除当前工作区上下文"
        title="本次提问不携带该窗口上下文"
        onClick={onDismiss}
        className="flex size-5 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="size-3.5" aria-hidden="true" />
      </button>
    </div>
  );
};
