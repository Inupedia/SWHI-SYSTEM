import React from 'react';
import type { StorageAdminOverview } from '@swhi/system-contracts';
import { ToneBadge, cn } from '@swhi/system-ui';
import { Cloud, Database, HardDrive } from '@swhi/system-ui/icons';
import { formatStorageBytes, renderStorageStatusBadge } from './storage-format';

export interface StorageRuntimeOverviewCardProps {
  overview: StorageAdminOverview;
}

function backendDisplayMeta(overview: StorageAdminOverview): {
  title: string;
  roleTag?: { label: string; tone: 'info' | 'warning' | 'neutral' };
} {
  if (overview.managedBackend === 's3') {
    const cfg = overview.backendConfig;
    if (cfg?.primaryS3Configured && (cfg.activeS3Profile ?? 'primary') === 'primary') {
      return {
        title: '平台默认主存储 (9000)',
        roleTag: { label: '默认主用', tone: 'info' },
      };
    }
    if (cfg?.primaryS3Configured) {
      return {
        title: '部门直连 S3 对象存储',
        roleTag: { label: '部门服务器', tone: 'neutral' },
      };
    }
    return { title: 'S3 / MinIO 独立对象存储' };
  }
  if (overview.managedBackend === 'wg_oss') {
    return {
      title: '企业对象存储网关 (wg-api)',
      roleTag: { label: '应急备用', tone: 'warning' },
    };
  }
  return { title: '服务器本机持久卷 (POSIX)' };
}

export const StorageRuntimeOverviewCard: React.FC<StorageRuntimeOverviewCardProps> = ({
  overview,
}) => {
  const rt = overview.backendRuntime;
  if (!rt) return null;

  const hasCapacity = typeof rt.capacityBytes === 'number' && rt.capacityBytes > 0;
  const usedBytes =
    typeof rt.usedBytes === 'number'
      ? rt.usedBytes
      : hasCapacity && typeof rt.availableBytes === 'number'
        ? Math.max(0, rt.capacityBytes! - rt.availableBytes)
        : undefined;
  const usagePercent =
    typeof rt.usagePercent === 'number'
      ? rt.usagePercent
      : hasCapacity && usedBytes !== undefined
        ? Math.min(100, Math.max(0, Number(((usedBytes / rt.capacityBytes!) * 100).toFixed(2))))
        : undefined;

  const barColorClass =
    usagePercent !== undefined && usagePercent >= 90
      ? 'bg-danger'
      : usagePercent !== undefined && usagePercent >= 75
        ? 'bg-warning'
        : 'bg-primary';

  const EngineIcon =
    overview.managedBackend === 's3'
      ? Database
      : overview.managedBackend === 'wg_oss'
        ? Cloud
        : HardDrive;

  const meta = backendDisplayMeta(overview);

  return (
    <div
      data-testid="storage-runtime-overview-card"
      className="space-y-3 rounded-xl border border-border/75 bg-surface-secondary/45 p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-control font-semibold text-foreground">
            <EngineIcon size={15} className="shrink-0 text-primary" aria-hidden="true" />
            {meta.title}
          </span>
          {renderStorageStatusBadge(rt.status)}
          {meta.roleTag && <ToneBadge tone={meta.roleTag.tone}>{meta.roleTag.label}</ToneBadge>}
          {overview.managedBackend === 's3' && overview.s3EndpointHost && (
            <ToneBadge tone="neutral">{overview.s3EndpointHost}</ToneBadge>
          )}
          {overview.managedBackend === 's3' && overview.s3Bucket && (
            <ToneBadge tone="info">桶 {overview.s3Bucket}</ToneBadge>
          )}
          {overview.managedBackend === 'wg_oss' && overview.wgOssEndpointHost && (
            <ToneBadge tone="neutral">{overview.wgOssEndpointHost}</ToneBadge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {typeof rt.onlineDisks === 'number' && (
            <ToneBadge tone={(rt.offlineDisks ?? 0) > 0 ? 'warning' : 'success'}>
              磁盘 {rt.onlineDisks} 在线
              {(rt.offlineDisks ?? 0) > 0 ? ` / ${rt.offlineDisks} 离线` : ''}
            </ToneBadge>
          )}
          {rt.backendType && <ToneBadge tone="neutral">{rt.backendType}</ToneBadge>}
          {rt.serverVersion && (
            <span className="text-caption text-muted-foreground tabular">
              版本 {rt.serverVersion.slice(0, 10)}
            </span>
          )}
        </div>
      </div>

      {hasCapacity && usagePercent !== undefined && (
        <div className="space-y-1.5" data-testid="storage-capacity-meter">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className="text-caption text-muted-foreground">物理存储使用率</span>
              <span
                data-testid="storage-usage-percent"
                className="text-section-title font-semibold text-foreground tabular"
              >
                {usagePercent.toFixed(2)}%
              </span>
            </div>
            <span className="text-caption text-muted-foreground tabular">
              已用 {formatStorageBytes(usedBytes)} / 总容量 {formatStorageBytes(rt.capacityBytes)} ·
              可用 {formatStorageBytes(rt.availableBytes)}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="存储空间使用率"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={usagePercent}
            className="h-2 w-full overflow-hidden rounded-full bg-border/60"
          >
            <div
              className={cn(
                'h-full rounded-full transition-[width,background-color]',
                barColorClass,
                usagePercent > 0 && usagePercent < 1.5 && 'min-w-1.5'
              )}
              style={{ width: `${Math.min(100, Math.max(0, usagePercent))}%` }}
            />
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 pt-0.5 @[42rem]/settings:grid-cols-4">
        <div className="rounded-lg border border-border/60 bg-surface-primary/65 px-3 py-2">
          <div className="text-caption text-muted-foreground">物理总容量</div>
          <div
            data-testid="storage-metric-capacity"
            className="mt-0.5 text-control font-semibold text-foreground tabular"
          >
            {hasCapacity ? formatStorageBytes(rt.capacityBytes) : '网关托管'}
          </div>
        </div>
        <div className="rounded-lg border border-border/60 bg-surface-primary/65 px-3 py-2">
          <div className="text-caption text-muted-foreground">剩余可用空间</div>
          <div
            data-testid="storage-metric-available"
            className="mt-0.5 text-control font-semibold text-foreground tabular"
          >
            {hasCapacity ? formatStorageBytes(rt.availableBytes) : '按需弹性分配'}
          </div>
        </div>
        <div className="rounded-lg border border-border/60 bg-surface-primary/65 px-3 py-2">
          <div className="text-caption text-muted-foreground">本平台托管活跃文件</div>
          <div className="mt-0.5 text-control font-semibold text-foreground tabular">
            {overview.totalActiveFiles} 个 · {formatStorageBytes(overview.totalManagedBytes)}
          </div>
        </div>
        <div className="rounded-lg border border-border/60 bg-surface-primary/65 px-3 py-2">
          <div className="text-caption text-muted-foreground">
            {typeof rt.totalBuckets === 'number' ? '存储桶与集群对象' : '单文件上传上限'}
          </div>
          <div className="mt-0.5 text-control font-semibold text-foreground tabular">
            {typeof rt.totalBuckets === 'number'
              ? `${rt.totalBuckets} 桶 · ${rt.totalObjects ?? 0} 对象`
              : formatStorageBytes(overview.maxUploadBytes)}
          </div>
        </div>
      </div>
    </div>
  );
};
