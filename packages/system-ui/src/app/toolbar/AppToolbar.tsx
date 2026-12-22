import * as React from 'react';
import { PanelLeft, PanelRight } from 'lucide-react';
import { cn } from '../../lib/cn.js';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip.js';

export interface AppToolbarProps {
  left?: React.ReactNode;
  center?: React.ReactNode;
  right?: React.ReactNode;
  navigatorOpen?: boolean;
  onToggleNavigator?: () => void;
  inspectorOpen?: boolean;
  onToggleInspector?: () => void;
  className?: string;
}

/**
 * @deprecated Prefer `AppShell` top header (`breadcrumb`, `headerRight`, `subHeader`).
 * Retained for App Factory templates and legacy layout compatibility.
 *
 * Compact contextual App Toolbar (44px) for business applications hosted inside SWHI System.
 * Never renders traffic-light window buttons or global enterprise navigation.
 */
export const AppToolbar: React.FC<AppToolbarProps> = ({
  left,
  center,
  right,
  navigatorOpen,
  onToggleNavigator,
  inspectorOpen,
  onToggleInspector,
  className,
}) => {
  return (
    <header
      data-testid="app-toolbar"
      className={cn(
        'macos-header-glass flex h-11 items-center justify-between gap-3 border-b border-border/80 px-3 select-none',
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        {onToggleNavigator && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                data-testid="toolbar-toggle-navigator"
                aria-label={navigatorOpen ? '折叠左侧导航 (Ctrl+\\)' : '展开左侧导航 (Ctrl+\\)'}
                aria-pressed={Boolean(navigatorOpen)}
                onClick={onToggleNavigator}
                className={cn(
                  'touch-target inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  navigatorOpen
                    ? 'bg-secondary text-foreground'
                    : 'text-muted-foreground hover:bg-secondary/70 hover:text-foreground'
                )}
              >
                <PanelLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent>{navigatorOpen ? '折叠左侧导航 (Ctrl+\\)' : '展开左侧导航 (Ctrl+\\)'}</TooltipContent>
          </Tooltip>
        )}
        {left}
      </div>

      {center && <div className="flex min-w-0 items-center justify-center">{center}</div>}

      <div className="flex shrink-0 items-center gap-2">
        {right}
        {onToggleInspector && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                data-testid="toolbar-toggle-inspector"
                aria-label={inspectorOpen ? '折叠检查器 (Ctrl+I)' : '展开检查器 (Ctrl+I)'}
                aria-pressed={Boolean(inspectorOpen)}
                onClick={onToggleInspector}
                className={cn(
                  'touch-target inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  inspectorOpen
                    ? 'bg-secondary text-foreground'
                    : 'text-muted-foreground hover:bg-secondary/70 hover:text-foreground'
                )}
              >
                <PanelRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent>{inspectorOpen ? '折叠检查器 (Ctrl+I)' : '展开检查器 (Ctrl+I)'}</TooltipContent>
          </Tooltip>
        )}
      </div>
    </header>
  );
};
