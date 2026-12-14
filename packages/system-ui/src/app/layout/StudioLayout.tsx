import * as React from 'react';
import { cn } from '../../lib/cn.js';
import { ScrollArea } from '../../ui/scroll-area';

export interface StudioLayoutProps {
  header?: React.ReactNode;
  rail?: React.ReactNode;
  railOpen?: boolean;
  inspector?: React.ReactNode;
  inspectorOpen?: boolean;
  actionBar?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

/**
 * @deprecated Prefer `AppShell` from `@swhi/system-ui` (with `scrollStage={false}` for custom split studios).
 * Retained for App Factory templates and legacy studio layout compatibility.
 *
 * Focused Task Studio Layout (Figma / Engineering Review Studio grammar):
 * Minimizes management chrome so deliverables, drawings, annotations, review comments,
 * and formal workflow transitions command maximum screen area.
 */
export const StudioLayout: React.FC<StudioLayoutProps> = ({
  header,
  rail,
  railOpen = true,
  inspector,
  inspectorOpen = true,
  actionBar,
  className,
  children,
}) => {
  return (
    <div
      data-testid="studio-layout"
      className={cn(
        'flex h-full min-h-0 w-full flex-col overflow-hidden bg-background text-control text-foreground antialiased',
        className
      )}
    >
      {header && <div className="shrink-0">{header}</div>}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {rail && railOpen && (
          <aside
            aria-label="成果与文件列表"
            data-testid="studio-rail"
            className="hidden w-[224px] shrink-0 flex-col overflow-hidden border-r border-border bg-muted/30 md:flex"
          >
            {rail}
          </aside>
        )}

        <main
          data-testid="studio-canvas"
          className="flex min-w-0 flex-1 flex-col overflow-hidden bg-muted/20"
        >
          <ScrollArea className="min-h-0 flex-1">{children}</ScrollArea>
        </main>

        {inspector && inspectorOpen && (
          <aside
            aria-label="办理依据与审查意见"
            data-testid="studio-inspector"
            className="hidden w-[340px] shrink-0 flex-col overflow-hidden border-l border-border bg-card lg:flex"
          >
            {inspector}
          </aside>
        )}
      </div>

      {actionBar && <div className="shrink-0">{actionBar}</div>}
    </div>
  );
};
