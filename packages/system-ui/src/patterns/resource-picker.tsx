import * as React from 'react';
import type {
  BusinessResourceRef,
  BusinessResourceSearchQuery,
  BusinessResourceType,
  ResolvedBusinessResource,
} from '@swhi/system-contracts';
import {
  AppWindow,
  Briefcase,
  Building2,
  CheckSquare,
  FileText,
  Layers,
  MessageSquare,
  Search,
  User,
  X,
} from 'lucide-react';
import { cn } from '../lib/cn';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';

export const BUSINESS_RESOURCE_TYPE_LABELS: Record<string, string> = {
  user: '人员',
  department: '部门',
  project: '项目',
  discipline: '专业',
  engineering_object: '工程对象',
  task: '任务',
  file: '文件',
  drawing: '图纸',
  model: '模型',
  message: '消息',
  conversation: '会话',
  submission: '提资',
  review: '校审',
  app: '应用',
};

function renderResourceIcon(type: string, className = 'size-3.5 shrink-0') {
  switch (type) {
    case 'user':
      return <User className={className} />;
    case 'department':
      return <Building2 className={className} />;
    case 'project':
      return <Briefcase className={className} />;
    case 'task':
      return <CheckSquare className={className} />;
    case 'file':
    case 'drawing':
    case 'submission':
      return <FileText className={className} />;
    case 'message':
    case 'conversation':
      return <MessageSquare className={className} />;
    case 'app':
      return <AppWindow className={className} />;
    default:
      return <Layers className={className} />;
  }
}

export interface ResourceMentionChipProps {
  resource: BusinessResourceRef;
  onClick?: (resource: BusinessResourceRef) => void;
  onRemove?: (resource: BusinessResourceRef) => void;
  className?: string;
}

export function ResourceMentionChip({
  resource,
  onClick,
  onRemove,
  className,
}: ResourceMentionChipProps) {
  const typeLabel = BUSINESS_RESOURCE_TYPE_LABELS[resource.type] ?? resource.type;
  const displayLabel = resource.label || resource.id;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border border-border bg-secondary/70 px-2 py-0.5 text-xs font-medium text-secondary-foreground transition-colors',
        onClick && 'cursor-pointer hover:bg-accent hover:text-accent-foreground',
        className
      )}
      title={`${typeLabel}: ${displayLabel}`}
    >
      <button
        type="button"
        onClick={onClick ? () => onClick(resource) : undefined}
        className="inline-flex items-center gap-1 text-left focus:outline-none"
      >
        {renderResourceIcon(resource.type, 'size-3 text-muted-foreground')}
        <span>@{displayLabel}</span>
      </button>
      {onRemove ? (
        <button
          type="button"
          aria-label={`移除 ${displayLabel}`}
          onClick={() => onRemove(resource)}
          className="ml-0.5 rounded-sm p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-3" />
        </button>
      ) : null}
    </span>
  );
}

const DEFAULT_FILTER_TYPES: BusinessResourceType[] = ['user', 'file', 'project', 'task', 'app'];

export interface ResourcePickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  allowedTypes?: BusinessResourceType[];
  projectId?: string;
  onSearch: (query: BusinessResourceSearchQuery) => Promise<ResolvedBusinessResource[]>;
  onSelect: (item: ResolvedBusinessResource) => void;
}

export function ResourcePickerDialog({
  open,
  onOpenChange,
  title = '选择协作资源',
  description = '搜索并引用人员、文件、项目、任务或应用',
  allowedTypes = DEFAULT_FILTER_TYPES,
  projectId,
  onSearch,
  onSelect,
}: ResourcePickerDialogProps) {
  const [queryText, setQueryText] = React.useState('');
  const [activeType, setActiveType] = React.useState<BusinessResourceType | 'all'>('all');
  const [items, setItems] = React.useState<ResolvedBusinessResource[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      const types = activeType === 'all' ? allowedTypes : [activeType];
      void onSearch({
        query: queryText.trim(),
        types,
        ...(projectId ? { projectId } : {}),
        limit: 20,
      })
        .then((results) => {
          if (!cancelled) setItems(results);
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : '搜索资源失败');
            setItems([]);
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, queryText, activeType, allowedTypes, projectId, onSearch]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg p-0 overflow-hidden">
        <DialogHeader className="px-4 pt-4 pb-2">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="px-4 pb-2 space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="输入关键字搜索人员、文件、项目、任务或应用..."
              className="pl-8"
              autoFocus
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={activeType === 'all' ? 'default' : 'outline'}
              onClick={() => setActiveType('all')}
              className="h-7 px-2.5 text-xs"
            >
              全部
            </Button>
            {allowedTypes.map((type) => (
              <Button
                key={type}
                type="button"
                size="sm"
                variant={activeType === type ? 'default' : 'outline'}
                onClick={() => setActiveType(type)}
                className="h-7 px-2.5 text-xs"
              >
                {BUSINESS_RESOURCE_TYPE_LABELS[type] ?? type}
              </Button>
            ))}
          </div>
        </div>

        <div className="max-h-72 overflow-y-auto border-t border-border px-2 py-2">
          {loading ? (
            <div className="py-8 text-center text-xs text-muted-foreground">正在搜索资源...</div>
          ) : error ? (
            <div className="py-8 text-center text-xs text-destructive">{error}</div>
          ) : items.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">未找到匹配的协作资源</div>
          ) : (
            <ul className="space-y-1">
              {items.map((item) => {
                const typeLabel = BUSINESS_RESOURCE_TYPE_LABELS[item.ref.type] ?? item.ref.type;
                return (
                  <li key={`${item.ref.provider}:${item.ref.type}:${item.ref.id}`}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(item);
                        onOpenChange(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground"
                    >
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                        {renderResourceIcon(item.ref.type, 'size-4')}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{item.title}</span>
                        {item.subtitle ? (
                          <span className="block truncate text-xs text-muted-foreground">
                            {item.subtitle}
                          </span>
                        ) : null}
                      </span>
                      <span className="shrink-0 rounded bg-secondary px-1.5 py-0.5 text-[11px] text-secondary-foreground">
                        {typeLabel}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
