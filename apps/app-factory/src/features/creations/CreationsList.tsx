import type { CreationSummary } from '@swhi/app-factory-contracts';
import {
  Button,
  EmptyState,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  SegmentedControl,
  Skeleton,
  Spinner,
} from '@swhi/system-ui';
import { Package, PackageOpen } from '@swhi/system-ui/icons';
import { ErrorNotice } from '../../components/ErrorNotice';
import { StatusPill } from '../../components/StatusPill';
import { creationDisplayStatus, formatRelativeTime, isActiveJobStatus } from './status';

const FILTERS = [
  { value: 'all', label: '全部' },
  { value: 'installed', label: '已安装' },
  { value: 'building', label: '开发中' },
  { value: 'ready', label: '待安装' },
] as const;
export type CreationFilter = (typeof FILTERS)[number]['value'];

function hasUninstalledVersion(creation: CreationSummary): boolean {
  return (
    creation.state !== 'uninstalled' &&
    creation.latestVersion?.status === 'approved' &&
    creation.latestVersion.version !== creation.installedVersion
  );
}

export function CreationsList({
  creations,
  loading,
  loadingMore = false,
  hasMore = false,
  error,
  onSelect,
  onRefresh,
  onLoadMore,
  filter,
  onFilterChange,
}: {
  creations: CreationSummary[];
  loading: boolean;
  loadingMore?: boolean;
  hasMore?: boolean;
  error: unknown | null;
  onSelect: (creationId: string) => void;
  onRefresh: () => void;
  onLoadMore?: () => void;
  filter: CreationFilter;
  onFilterChange: (filter: CreationFilter) => void;
}) {
  const rows = creations.filter((creation) => {
    if (filter === 'installed') return Boolean(creation.installedVersion);
    if (filter === 'building') return isActiveJobStatus(creation.activeJob?.status);
    if (filter === 'ready') return hasUninstalledVersion(creation);
    return true;
  });

  return (
    <div className="space-y-4">
      {error != null && <ErrorNotice title="无法加载应用列表" error={error} onRetry={onRefresh} />}

      {creations.length > 0 && (
        <SegmentedControl
          value={filter}
          options={FILTERS}
          onValueChange={onFilterChange}
          ariaLabel="筛选我的应用"
          className="max-w-full"
        />
      )}

      {loading && creations.length === 0 && (
        <div className="space-y-2" role="status" aria-label="正在加载应用列表">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      )}

      {!loading && rows.length === 0 && !error && (
        <EmptyState className="py-12">
          <EmptyHeader>
            <EmptyMedia variant="icon"><PackageOpen aria-hidden="true" /></EmptyMedia>
            <EmptyTitle>{creations.length === 0 ? '还没有应用' : '这个分类暂无应用'}</EmptyTitle>
            <EmptyDescription>
              {creations.length === 0
                ? '提交需求后，可在这里查看应用进度。'
                : '可切换至「全部」查看已创建的应用。'}
            </EmptyDescription>
          </EmptyHeader>
          {creations.length > 0 && filter !== 'all' && (
            <Button type="button" variant="outline" size="sm" onClick={() => onFilterChange('all')}>
              查看全部
            </Button>
          )}
        </EmptyState>
      )}

      {rows.length > 0 && (
        <ul className="divide-y divide-border border-y border-border" aria-label="应用列表">
          {rows.map((creation) => {
            const status = creationDisplayStatus(creation);
            const action = isActiveJobStatus(creation.activeJob?.status)
              ? '查看进度'
              : hasUninstalledVersion(creation)
                ? '查看待安装版本'
                : '查看应用';
            return (
              <li key={creation.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                <Package className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1 basis-32">
                  <h2 className="break-words text-control font-medium">{creation.title}</h2>
                  <p className="text-supporting text-muted-foreground">
                    {creation.installedVersion && `v${creation.installedVersion} · `}
                    <time dateTime={creation.updatedAt}>{formatRelativeTime(creation.updatedAt)}</time>
                  </p>
                </div>
                <StatusPill tone={status.tone}>{status.label}</StatusPill>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`${action}：${creation.title}`}
                  onClick={() => onSelect(creation.id)}
                >
                  {action}
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      {hasMore && onLoadMore && (
        <div className="flex justify-center pt-1">
          <Button type="button" variant="outline" size="sm" disabled={loadingMore} onClick={onLoadMore}>
            {loadingMore && <Spinner aria-hidden="true" />}
            {loadingMore ? '正在加载…' : '加载更多'}
          </Button>
        </div>
      )}
    </div>
  );
}
