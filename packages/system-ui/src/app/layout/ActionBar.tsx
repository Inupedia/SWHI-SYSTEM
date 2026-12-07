import * as React from 'react';
import { cn } from '../../lib/cn.js';

export interface ActionBarProps {
  status?: React.ReactNode;
  dirty?: boolean;
  dirtyLabel?: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * Sticky bottom formal business ActionBar separating draft edits from formal submissions/transitions.
 */
export const ActionBar: React.FC<ActionBarProps> = ({
  status,
  dirty = false,
  dirtyLabel = '存在未保存修改',
  children,
  className,
}) => {
  return (
    <div
      data-testid="app-action-bar"
      className={cn(
        'flex h-12 items-center justify-between gap-3 border-t border-border bg-card/95 px-4 text-xs backdrop-blur-md',
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5 text-muted-foreground">
        {dirty && (
          <span
            data-testid="action-bar-dirty-badge"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-300"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
            {dirtyLabel}
          </span>
        )}
        <div className="truncate">{status}</div>
      </div>

      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
};
