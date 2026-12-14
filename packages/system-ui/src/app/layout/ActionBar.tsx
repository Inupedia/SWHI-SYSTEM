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
 * @deprecated Prefer `AppShell` stage footer actions or `RecordDrawer` footers.
 * Retained for App Factory templates and legacy layout compatibility.
 *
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
        'flex h-12 items-center justify-between gap-3 border-t border-border bg-card/95 px-4 text-caption backdrop-blur-md',
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5 text-muted-foreground">
        {dirty && (
          <span
            data-testid="action-bar-dirty-badge"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-warning-soft px-2.5 py-0.5 text-caption font-medium text-warning"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-warning" aria-hidden="true" />
            {dirtyLabel}
          </span>
        )}
        <div className="truncate">{status}</div>
      </div>

      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
};
