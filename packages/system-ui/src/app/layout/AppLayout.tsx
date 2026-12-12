import * as React from 'react';
import { cn } from '../../lib/cn.js';

export interface AppLayoutProps {
  toolbar?: React.ReactNode;
  navigator?: React.ReactNode;
  inspector?: React.ReactNode;
  actionBar?: React.ReactNode;
  navigatorOpen?: boolean;
  inspectorOpen?: boolean;
  navigatorWidthClass?: string;
  inspectorWidthClass?: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Standard 3-pane Enterprise App Layout (Finder / Linear / Xcode grammar):
 *  - Top contextual AppToolbar (never duplicates System window controls)
 *  - Collapsible left Navigator (collections / object tree / WBS)
 *  - Flexible central Canvas
 *  - Collapsible right Inspector (dynamic properties / metadata)
 *  - Optional bottom ActionBar (formal business actions)
 */
export const AppLayout: React.FC<AppLayoutProps> = ({
  toolbar,
  navigator,
  inspector,
  actionBar,
  navigatorOpen = true,
  inspectorOpen = true,
  navigatorWidthClass = 'w-[228px]',
  inspectorWidthClass = 'w-[316px]',
  className,
  children,
}) => {
  return (
    <div
      className={cn(
        'flex h-full min-h-0 w-full flex-col overflow-hidden bg-background text-control text-foreground antialiased',
        className
      )}
    >
      {toolbar && <div className="shrink-0">{toolbar}</div>}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {navigator && navigatorOpen && (
          <aside
            aria-label="左侧导航"
            data-testid="app-navigator"
            className={cn(
              'hidden shrink-0 flex-col overflow-hidden border-r border-border bg-muted/35 md:flex',
              navigatorWidthClass
            )}
          >
            {navigator}
          </aside>
        )}

        <main
          data-testid="app-canvas"
          className="flex min-w-0 flex-1 flex-col overflow-hidden bg-background"
        >
          <div className="min-h-0 flex-1 overflow-auto">{children}</div>
          {actionBar && <div className="shrink-0">{actionBar}</div>}
        </main>

        {inspector && inspectorOpen && (
          <aside
            aria-label="对象检查器"
            data-testid="app-inspector"
            className={cn(
              'hidden shrink-0 flex-col overflow-hidden border-l border-border bg-card/60 lg:flex',
              inspectorWidthClass
            )}
          >
            {inspector}
          </aside>
        )}
      </div>
    </div>
  );
};
