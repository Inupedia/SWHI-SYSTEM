import type { CreationSummary } from '@swhi/app-factory-contracts';
import {
  cn,
  EmptyState,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Skeleton,
} from '@swhi/system-ui';
import { PackageOpen } from '@swhi/system-ui/icons';
import { ErrorNotice } from '../../components/ErrorNotice';
import { StatusPill } from '../../components/StatusPill';
import { creationDisplayStatus, formatRelativeTime } from './status';

export function CreationsList({
  creations,
  loading,
  error,
  selectedId,
  onSelect,
  onRefresh,
  emptyTitle = '还没有应用',
  emptyDescription = '在左侧描述一个需求，创建后会在这里显示任务与版本。',
}: {
  creations: CreationSummary[];
  loading: boolean;
  error: unknown | null;
  selectedId: string | null;
  onSelect: (creationId: string) => void;
  onRefresh: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  return (
    <div className="space-y-2">
      {error ? <ErrorNotice title="无法加载应用列表" error={error} onRetry={onRefresh} /> : null}

      {loading && creations.length === 0 && (
        <div className="space-y-2" aria-label="正在加载应用列表">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      )}

      {!loading && creations.length === 0 && !error && (
        <EmptyState className="border border-dashed border-border bg-surface-secondary/50 p-6 md:p-8">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PackageOpen aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>{emptyTitle}</EmptyTitle>
            <EmptyDescription>{emptyDescription}</EmptyDescription>
          </EmptyHeader>
        </EmptyState>
      )}

      {creations.length > 0 && (
        <ul className="space-y-1" aria-label="应用列表">
          {creations.map((creation) => {
            const status = creationDisplayStatus(creation);
            const selected = creation.id === selectedId;
            return (
              <li key={creation.id}>
                <button
                  type="button"
                  onClick={() => onSelect(creation.id)}
                  aria-current={selected ? 'page' : undefined}
                  className={cn(
                    'w-full rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    selected
                      ? 'border-primary/30 bg-accent'
                      : 'border-transparent hover:bg-muted/70'
                  )}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0 truncate text-control font-medium text-foreground">
                      {creation.title}
                    </span>
                    <StatusPill tone={status.tone}>{status.label}</StatusPill>
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-supporting text-muted-foreground">
                    <span>
                      {creation.installedVersion
                        ? `已安装 ${creation.installedVersion}`
                        : creation.latestVersion
                          ? `候选 ${creation.latestVersion.version}`
                          : '暂无版本'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <time dateTime={creation.updatedAt}>{formatRelativeTime(creation.updatedAt)}</time>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {loading && creations.length > 0 && (
        <p role="status" aria-live="polite" className="text-supporting text-muted-foreground">
          正在刷新应用列表…
        </p>
      )}
    </div>
  );
}
