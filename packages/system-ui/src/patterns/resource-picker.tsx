import * as React from 'react';
import type {
  BusinessResourceRef,
  BusinessResourceSearchQuery,
  BusinessResourceType,
  ResolvedBusinessResource,
} from '@swhi/system-contracts';
import {
  AlertCircle,
  AppWindow,
  Briefcase,
  Building2,
  CheckSquare,
  FileText,
  Layers,
  MessageSquare,
  RefreshCw,
  User,
  X,
} from 'lucide-react';
import { cn } from '../lib/cn';
import { SegmentedControl } from '../primitives/SegmentedControl';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { ScrollArea } from '../ui/scroll-area';
import { SearchInput } from '../ui/search-input';
import { Skeleton } from '../ui/skeleton';
import { ToneBadge } from '../ui/tone-badge';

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
        'inline-flex items-center gap-1 rounded-md border border-border bg-secondary/70 px-2 py-0.5 text-caption font-medium text-secondary-foreground transition-colors',
        onClick && 'cursor-pointer hover:bg-accent hover:text-accent-foreground',
        className
      )}
      aria-label={`${typeLabel}: ${displayLabel}`}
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

const RESOURCE_DOMAIN_META: Record<
  string,
  { title: string; placeholder: string; empty: string; iconBg: string }
> = {
  task: {
    title: '引用任务',
    placeholder: '搜索任务名称、编号或负责人…',
    empty: '未找到匹配的任务',
    iconBg: 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-200',
  },
  project: {
    title: '引用项目',
    placeholder: '搜索项目名称或编号…',
    empty: '未找到匹配的项目',
    iconBg: 'bg-indigo-500/12 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200',
  },
  app: {
    title: '引用应用',
    placeholder: '搜索系统应用名称…',
    empty: '未找到匹配的应用',
    iconBg: 'bg-orange-500/12 text-orange-700 dark:bg-orange-500/20 dark:text-orange-200',
  },
  file: {
    title: '引用文件',
    placeholder: '搜索文件名或目录…',
    empty: '未找到匹配的文件',
    iconBg: 'bg-amber-500/12 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200',
  },
  user: {
    title: '选择人员',
    placeholder: '搜索成员姓名或部门…',
    empty: '未找到匹配的成员',
    iconBg: 'bg-primary/12 text-primary dark:bg-primary/22 dark:text-blue-200',
  },
};

export interface ResourcePickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  placeholder?: string;
  emptyText?: string;
  allowedTypes?: BusinessResourceType[];
  initialType?: BusinessResourceType | 'all';
  projectId?: string;
  onSearch: (query: BusinessResourceSearchQuery) => Promise<ResolvedBusinessResource[]>;
  onSelect: (item: ResolvedBusinessResource) => void;
}

export function ResourcePickerDialog({
  open,
  onOpenChange,
  title,
  description,
  placeholder,
  emptyText,
  allowedTypes = DEFAULT_FILTER_TYPES,
  initialType = 'all',
  projectId,
  onSearch,
  onSelect,
}: ResourcePickerDialogProps) {
  const singleType = allowedTypes.length === 1 ? allowedTypes[0]! : null;
  const domainMeta = singleType ? RESOURCE_DOMAIN_META[singleType] : undefined;
  const resolvedTitle = title ?? domainMeta?.title ?? '引用协作资源';
  const resolvedDescription =
    description ?? (domainMeta ? domainMeta.placeholder : '搜索并引用人员、文件、项目、任务或应用');
  const resolvedPlaceholder =
    placeholder ?? domainMeta?.placeholder ?? '搜索人员、文件、项目、任务或应用…';
  const resolvedEmpty = emptyText ?? domainMeta?.empty ?? '未找到匹配的协作资源';
  const effectiveInitialType: BusinessResourceType | 'all' = singleType ?? initialType;

  const [queryText, setQueryText] = React.useState('');
  const [activeType, setActiveType] = React.useState<BusinessResourceType | 'all'>(
    effectiveInitialType
  );
  const [items, setItems] = React.useState<ResolvedBusinessResource[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [retryNonce, setRetryNonce] = React.useState(0);

  React.useEffect(() => {
    if (open) {
      setActiveType(effectiveInitialType);
      setQueryText('');
    }
  }, [open, effectiveInitialType]);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    const timer = setTimeout(() => {
      const types = singleType ? [singleType] : activeType === 'all' ? allowedTypes : [activeType];
      void onSearch({
        query: queryText.trim(),
        types,
        ...(projectId ? { projectId } : {}),
        limit: 25,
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
  }, [open, queryText, activeType, allowedTypes, singleType, projectId, onSearch, retryNonce]);

  const filterOptions = React.useMemo(
    () => [
      { value: 'all' as const, label: '全部' },
      ...allowedTypes.map((type) => ({
        value: type,
        label: BUSINESS_RESOURCE_TYPE_LABELS[type] ?? type,
      })),
    ],
    [allowedTypes]
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        scrollable={false}
        data-testid={singleType ? `resource-picker-${singleType}` : 'resource-picker-dialog'}
        className="max-w-lg gap-0 p-0 sm:p-0"
      >
        <DialogHeader className="px-5 pb-3 pt-5">
          <div className="flex items-center gap-2.5">
            {singleType ? (
              <span
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-lg',
                  domainMeta?.iconBg ?? 'bg-muted text-muted-foreground'
                )}
                aria-hidden="true"
              >
                {renderResourceIcon(singleType, 'size-4')}
              </span>
            ) : null}
            <div className="min-w-0">
              <DialogTitle>{resolvedTitle}</DialogTitle>
              <DialogDescription className="sr-only">{resolvedDescription}</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-2.5 px-5 pb-3.5">
          <SearchInput
            value={queryText}
            onChange={setQueryText}
            onClear={() => setQueryText('')}
            placeholder={resolvedPlaceholder}
            autoFocus
          />

          {!singleType ? (
            <SegmentedControl<BusinessResourceType | 'all'>
              size="md"
              fullWidth
              ariaLabel="资源类型筛选"
              value={activeType}
              onValueChange={setActiveType}
              options={filterOptions}
            />
          ) : null}
        </div>

        <ScrollArea className="h-[320px] max-h-[50dvh] border-t border-border/75">
          <div className="p-2">
            {loading && items.length === 0 ? (
              <div className="space-y-1 p-1">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="flex items-center gap-3 rounded-lg px-2.5 py-2">
                    <Skeleton className="size-8 shrink-0 rounded-md" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3.5 w-32" />
                      <Skeleton className="h-3 w-48 opacity-75" />
                    </div>
                  </div>
                ))}
              </div>
            ) : error ? (
              <div className="flex flex-col items-center gap-2 py-10 text-center">
                <AlertCircle className="size-6 text-destructive" aria-hidden="true" />
                <p className="text-supporting text-destructive">{error}</p>
                <Button
                  type="button"
                  size="md"
                  variant="outline"
                  onClick={() => setRetryNonce((n) => n + 1)}
                >
                  <RefreshCw className="mr-1.5 size-3.5" aria-hidden="true" />
                  重试
                </Button>
              </div>
            ) : items.length === 0 ? (
              <div className="py-10 text-center text-supporting text-muted-foreground">
                {resolvedEmpty}
              </div>
            ) : (
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const typeLabel = BUSINESS_RESOURCE_TYPE_LABELS[item.ref.type] ?? item.ref.type;
                  const itemMeta = RESOURCE_DOMAIN_META[item.ref.type];
                  return (
                    <li key={`${item.ref.provider}:${item.ref.type}:${item.ref.id}`}>
                      <button
                        type="button"
                        onClick={() => {
                          onSelect(item);
                          onOpenChange(false);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-control transition-colors hover:bg-muted/70"
                      >
                        <span
                          className={cn(
                            'flex size-8 shrink-0 items-center justify-center rounded-md',
                            itemMeta?.iconBg ?? 'bg-muted text-muted-foreground'
                          )}
                        >
                          {renderResourceIcon(item.ref.type, 'size-4')}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-foreground">
                            {item.title}
                          </span>
                          {item.subtitle ? (
                            <span className="block truncate text-caption text-muted-foreground">
                              {item.subtitle}
                            </span>
                          ) : null}
                        </span>
                        {!singleType ? <ToneBadge tone="neutral">{typeLabel}</ToneBadge> : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
