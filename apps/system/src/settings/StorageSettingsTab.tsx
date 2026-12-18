import React, { useCallback, useEffect, useState } from 'react';
import { StorageAdminOverviewSchema, type StorageAdminOverview } from '@swhi/system-contracts';
import { Button, FeedbackModal, SettingsGroup, SettingsRow, ToneBadge } from '@swhi/system-ui';
import { Database, HardDrive, RefreshCw } from '@swhi/system-ui/icons';

function formatStorageBytes(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes < 1024 * 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  return `${(bytes / (1024 * 1024 * 1024 * 1024)).toFixed(2)} TB`;
}

function statusBadge(status: 'online' | 'degraded' | 'offline') {
  if (status === 'online') return <ToneBadge tone="success">在线</ToneBadge>;
  if (status === 'degraded') return <ToneBadge tone="warning">降级</ToneBadge>;
  return <ToneBadge tone="danger">离线</ToneBadge>;
}

export const StorageSettingsTab: React.FC = () => {
  const [overview, setOverview] = useState<StorageAdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/v1/admin/storage/overview', {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        setError(`读取存储管理状态失败（HTTP ${response.status}）`);
        setLoading(false);
        return;
      }
      const raw: unknown = await response.json();
      const parsed = StorageAdminOverviewSchema.safeParse(raw);
      if (!parsed.success) {
        setError('存储管理状态响应格式校验失败');
        setLoading(false);
        return;
      }
      setOverview(parsed.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : '网络请求异常');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  return (
    <div className="space-y-5" data-testid="settings-storage-tab">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-section-title font-semibold text-foreground">统一文件存储管理</h3>
          <p className="text-supporting text-muted-foreground">
            查看托管存储后端（POSIX / S3）、各空间容量健康度、项目独立文件空间与协同提资保留锁定指标。
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={loading}
          onClick={() => void loadOverview()}
        >
          <RefreshCw size={14} aria-hidden="true" />
          {loading ? '刷新中…' : '刷新状态'}
        </Button>
      </div>

      <FeedbackModal
        open={Boolean(error)}
        resetKey={error}
        tone="error"
        title="存储管理状态加载失败"
        message={error ?? ''}
        onRetry={() => void loadOverview()}
        testId="storage-settings-error-dialog"
      />

      {error && !overview && (
        <div className="rounded-xl border border-dashed border-border bg-surface-secondary/40 px-4 py-6 text-center text-control text-muted-foreground">
          暂无法获取统一文件存储状态，请点击右上角「刷新状态」重试。
        </div>
      )}

      {overview && !overview.serviceAvailable && (
        <div className="rounded-xl border border-border bg-surface-secondary px-4 py-3 text-control text-muted-foreground">
          {overview.errorMessage || '统一文件中心当前未启用。'}
        </div>
      )}

      {overview && overview.serviceAvailable && (
        <>
          <SettingsGroup title="托管后端与单文件限额">
            <SettingsRow
              label="当前托管存储引擎"
              hint={
                overview.managedBackend === 's3'
                  ? `S3 兼容对象存储 · Bucket: ${overview.s3Bucket ?? '—'} · Endpoint: ${overview.s3EndpointHost ?? '—'}`
                  : '本地持久化卷（POSIX /data/swhi-files/SWHI-Managed，零额外容器依赖）'
              }
              control={
                <span className="inline-flex items-center gap-1.5">
                  {overview.managedBackend === 's3' ? (
                    <Database size={14} aria-hidden="true" />
                  ) : (
                    <HardDrive size={14} aria-hidden="true" />
                  )}
                  <ToneBadge tone={overview.managedBackend === 's3' ? 'info' : 'success'}>
                    {overview.managedBackend === 's3' ? 'S3 对象存储' : 'POSIX 托管卷'}
                  </ToneBadge>
                </span>
              }
            />
            <SettingsRow
              label="单文件流式上传上限"
              hint="支持并发分片断点续传与 RFC 9110 Range 206 按需流式读取"
              control={
                <span className="text-control font-medium text-foreground tabular">
                  {formatStorageBytes(overview.maxUploadBytes)}
                </span>
              }
            />
          </SettingsGroup>

          <SettingsGroup title="全平台资源与工程协同指标">
            <div className="grid gap-3 p-3 sm:grid-cols-4">
              <div className="rounded-lg border border-border bg-surface-secondary px-3 py-2">
                <p className="text-caption text-muted-foreground">活跃托管文件</p>
                <p className="mt-0.5 text-section-title font-semibold text-foreground tabular">
                  {overview.totalActiveFiles}
                </p>
                <p className="text-caption text-muted-foreground tabular">
                  共 {formatStorageBytes(overview.totalManagedBytes)}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-surface-secondary px-3 py-2">
                <p className="text-caption text-muted-foreground">项目独立空间</p>
                <p className="mt-0.5 text-section-title font-semibold text-foreground tabular">
                  {overview.projectSpaceCount}
                </p>
                <p className="text-caption text-muted-foreground">已绑定生产管理项目</p>
              </div>
              <div className="rounded-lg border border-border bg-surface-secondary px-3 py-2">
                <p className="text-caption text-muted-foreground">业务附件关联</p>
                <p className="mt-0.5 text-section-title font-semibold text-foreground tabular">
                  {overview.activeResourceLinks}
                </p>
                <p className="text-caption text-muted-foreground tabular">
                  独占编辑锁 {overview.activeEditLocks} 个
                </p>
              </div>
              <div className="rounded-lg border border-border bg-surface-secondary px-3 py-2">
                <p className="text-caption text-muted-foreground">提资与归档版本保护</p>
                <p className="mt-0.5 text-section-title font-semibold text-foreground tabular">
                  {overview.retentionCounts.pinnedSubmission + overview.retentionCounts.archived}
                </p>
                <p className="text-caption text-muted-foreground tabular">
                  待确认暂挂 {overview.retentionCounts.pendingSubmission} · 回收站 {overview.trashedFiles}
                </p>
              </div>
            </div>
          </SettingsGroup>

          <SettingsGroup title="存储位置（Locations）健康与容量">
            <div className="divide-y divide-border">
              {overview.locations.map((loc) => {
                const hasCap =
                  typeof loc.capacityBytes === 'number' &&
                  loc.capacityBytes > 0 &&
                  typeof loc.availableBytes === 'number';
                const usedPct = hasCap
                  ? Math.min(
                      100,
                      Math.max(
                        1,
                        Math.round(
                          ((loc.capacityBytes! - loc.availableBytes!) / loc.capacityBytes!) * 100
                        )
                      )
                    )
                  : null;

                return (
                  <div key={loc.id} className="space-y-1.5 px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-control font-medium text-foreground">{loc.name}</span>
                        <span className="text-caption text-muted-foreground">({loc.id})</span>
                        {loc.readOnly && <ToneBadge tone="neutral">只读挂载</ToneBadge>}
                        <ToneBadge tone="neutral">
                          {loc.backing === 's3'
                            ? 'S3'
                            : loc.backing === 'mount'
                              ? '独立挂载'
                              : '目录卷'}
                        </ToneBadge>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-caption text-muted-foreground tabular">
                          {loc.activeFileCount} 份文件 · {formatStorageBytes(loc.activeBytes)}
                        </span>
                        {statusBadge(loc.status)}
                      </div>
                    </div>
                    {hasCap && usedPct !== null && (
                      <div className="space-y-1">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full bg-primary"
                            style={{ width: `${usedPct}%` }}
                          />
                        </div>
                        <p className="text-caption text-muted-foreground tabular">
                          可用 {formatStorageBytes(loc.availableBytes)} / 总计{' '}
                          {formatStorageBytes(loc.capacityBytes)}（已用 {usedPct}%）
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </SettingsGroup>
        </>
      )}
    </div>
  );
};
