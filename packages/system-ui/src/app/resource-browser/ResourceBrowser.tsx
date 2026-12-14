import * as React from 'react';
import { LayoutGrid, List, Search, Table2 } from 'lucide-react';
import { cn } from '../../lib/cn.js';

export type ResourceViewMode = 'list' | 'table' | 'cards';

export interface ResourceBrowserHeaderProps {
  title: string;
  count?: number;
  searchValue: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  viewMode: ResourceViewMode;
  onViewModeChange: (mode: ResourceViewMode) => void;
  filters?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

const VIEW_MODES: Array<{ id: ResourceViewMode; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'list', label: '列表', Icon: List },
  { id: 'table', label: '表格', Icon: Table2 },
  { id: 'cards', label: '卡片', Icon: LayoutGrid },
];

/**
 * @deprecated Prefer composing `AppShell` with `AppPage`, `PageHeader`, `PageToolbar`, `SearchInput`, and `SegmentedControl`.
 * Retained for App Factory templates and legacy layout compatibility.
 *
 * Finder + Linear style Resource Browser header with instant search, view mode switch,
 * facet filters, and object count pill.
 */
export const ResourceBrowserHeader: React.FC<ResourceBrowserHeaderProps> = ({
  title,
  count,
  searchValue,
  onSearchChange,
  searchPlaceholder = '搜索名称、编码或负责人…',
  viewMode,
  onViewModeChange,
  filters,
  actions,
  className,
}) => (
  <div className={cn('space-y-2.5 border-b border-border bg-card/40 px-4 py-3', className)}>
    <div className="flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex items-center gap-2">
        <h1 className="text-section-title font-semibold text-foreground">{title}</h1>
        {count !== undefined && (
          <span className="rounded-full bg-secondary px-2 py-0.5 text-caption font-medium tabular-nums text-muted-foreground">
            {count}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <input
            type="search"
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            data-testid="resource-browser-search"
            className="h-8 w-56 rounded-lg border border-input bg-background pl-8 pr-3 text-caption text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>

        <div
          role="group"
          aria-label="切换视图"
          className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5"
        >
          {VIEW_MODES.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              data-testid={`resource-view-${id}`}
              aria-label={label}
              aria-pressed={viewMode === id}
              onClick={() => onViewModeChange(id)}
              className={cn(
                'inline-flex h-7 items-center gap-1 rounded-md px-2 text-caption transition-colors',
                viewMode === id
                  ? 'bg-background font-medium text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>

        {actions}
      </div>
    </div>

    {filters && <div className="flex flex-wrap items-center gap-1.5">{filters}</div>}
  </div>
);
