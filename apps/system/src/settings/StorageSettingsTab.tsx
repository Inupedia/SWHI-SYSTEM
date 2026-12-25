import React, { useCallback, useEffect, useState } from 'react';
import type { PlatformSdk } from '@swhi/api-client/platform';
import {
  SYSTEM_STORAGE_PERMISSIONS,
  StorageAdminOverviewSchema,
  hasSystemPermission,
  type StorageAdminOverview,
  type UserSummary,
} from '@swhi/system-contracts';
import { Button, SettingsGroup, SettingsRow, ToneBadge, messageOf, notify } from '@swhi/system-ui';
import { RefreshCw } from '@swhi/system-ui/icons';
import { BlobDestroySection } from './storage/BlobDestroySection';
import { BlobMaintenanceSection } from './storage/BlobMaintenanceSection';
import { ExternalNasSection } from './storage/ExternalNasSection';
import { ManagedBackendSection } from './storage/ManagedBackendSection';
import { StorageRuntimeOverviewCard } from './storage/StorageRuntimeOverviewCard';
import { formatStorageBytes, renderStorageStatusBadge } from './storage/storage-format';

export interface StorageSettingsTabProps {
  sdk: PlatformSdk;
  user?: Pick<UserSummary, 'roles' | 'systemPermissions'> | null;
}

export const StorageSettingsTab: React.FC<StorageSettingsTabProps> = ({ sdk, user }) => {
  const canSwitchBackend =
    user === undefined ? true : hasSystemPermission(user, SYSTEM_STORAGE_PERMISSIONS.switchBackend);
  const canManageNas =
    user === undefined ? true : hasSystemPermission(user, SYSTEM_STORAGE_PERMISSIONS.manageNas);
  const canManageBlobs =
    user === undefined ? true : hasSystemPermission(user, SYSTEM_STORAGE_PERMISSIONS.manageBlobs);
  const [overview, setOverview] = useState<StorageAdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [switchingBackendId, setSwitchingBackendId] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const raw = await sdk.admin.getAdminStorageOverview();
      const parsed = StorageAdminOverviewSchema.safeParse(raw);
      if (!parsed.success) {
        notify.error('存储管理状态响应格式校验失败');
        return;
      }
      setOverview(parsed.data);
    } catch (err) {
      notify.error(messageOf(err, '读取存储管理状态失败'));
    } finally {
      setLoading(false);
    }
  }, [sdk]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleActivateRegisteredBackend = async (backend: {
    id: string;
    kind: StorageAdminOverview['managedBackend'];
    label: string;
  }) => {
    setSwitchingBackendId(backend.id);
    try {
      const next = await sdk.admin.updateAdminStorageBackend({
        activeBackend: backend.kind,
        backendId: backend.id,
      });
      const parsed = StorageAdminOverviewSchema.safeParse(next);
      if (parsed.success) {
        setOverview(parsed.data);
      } else {
        await loadOverview();
      }
      notify.success(`已将默认写入引擎切换为「${backend.label}」`);
    } catch (err) {
      notify.error(messageOf(err, `切换至「${backend.label}」失败`));
    } finally {
      setSwitchingBackendId(null);
    }
  };

  return (
    <div className="space-y-5" data-testid="settings-storage-tab">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-[1_1_18rem]">
          <h3 className="text-section-title font-semibold text-foreground">统一文件存储与 NAS 管理</h3>
          <p className="text-supporting text-muted-foreground">
            在线切换托管存储引擎（企业 wg-api 对象存储 / S3 / 本地卷），管理员工按账号登录的外部群晖 / SMB NAS 服务器。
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

      {overview && !overview.serviceAvailable && (
        <div className="rounded-xl border border-border bg-surface-secondary px-4 py-3 text-control text-muted-foreground">
          {overview.errorMessage || '统一文件中心当前未启用。'}
        </div>
      )}

      {overview && overview.serviceAvailable && (
        <>
          {canSwitchBackend ? (
            <ManagedBackendSection sdk={sdk} overview={overview} onUpdated={setOverview} />
          ) : (
            <SettingsGroup
              title="系统托管存储引擎（只读视图）"
              description="当前账号仅拥有存储运行状态查看权限；切换默认托管存储引擎需由平台管理员授权。"
            >
              <div className="p-3">
                <StorageRuntimeOverviewCard overview={overview} />
              </div>
            </SettingsGroup>
          )}

          {canManageNas && (
            <ExternalNasSection
              sdk={sdk}
              locations={overview.remoteLocations ?? []}
              onChanged={loadOverview}
            />
          )}

          <SettingsGroup title="工作空间容量与协同提资指标">
            <SettingsRow
              label="托管活跃文件与项目空间"
              hint={`回收站暂存 ${overview.trashedFiles} 个文件 · 已初始化 ${overview.projectSpaceCount} 个工程项目空间`}
              control={
                <span className="text-control font-medium text-foreground tabular">
                  {overview.totalActiveFiles} 个文件 · {formatStorageBytes(overview.totalManagedBytes)}
                </span>
              }
            />
            <SettingsRow
              label="版本保留状态分布"
              hint="正式提资与归档版本受防误删锁定保护，业务引用与历史版本永久可追溯"
              control={
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <ToneBadge tone="neutral">常规 {overview.retentionCounts.standard}</ToneBadge>
                  <ToneBadge tone="warning">
                    暂存锁 {overview.retentionCounts.pendingSubmission}
                  </ToneBadge>
                  <ToneBadge tone="info">
                    正式提资 {overview.retentionCounts.pinnedSubmission}
                  </ToneBadge>
                  <ToneBadge tone="success">归档 {overview.retentionCounts.archived}</ToneBadge>
                </div>
              }
            />
            <SettingsRow
              label="业务关联引用与协同编辑锁"
              hint="来自生产管理等业务系统的正式附件关联及 CAD/WPS 排他签出锁"
              control={
                <span className="text-control text-foreground tabular">
                  关联 {overview.activeResourceLinks} 条 · 活跃锁 {overview.activeEditLocks} 个
                </span>
              }
            />
          </SettingsGroup>

          {(overview.registeredBackends?.length || overview.blobMetrics) && (
            <SettingsGroup
              title="已注册存储后端与物理对象池 (Blob Registry)"
              description="内容寻址物理对象与逻辑指针分离；切换存储桶时保留历史后端为只读，原文件自动直达读取。"
            >
              {overview.blobMetrics && (
                <SettingsRow
                  label="内容寻址物理对象统计"
                  hint={`待 GC 回收 ${overview.blobMetrics.orphanedBlobs} 个 (${formatStorageBytes(overview.blobMetrics.orphanedBlobBytes)}) · 脱离态指针 ${overview.blobMetrics.detachedNodes} 个 · 合规已销毁 ${overview.blobMetrics.destroyedBlobs} 个`}
                  control={
                    <span className="text-control font-medium text-foreground tabular">
                      {overview.blobMetrics.activeBlobs} 个物理对象 ·{' '}
                      {formatStorageBytes(overview.blobMetrics.activeBlobBytes)}
                    </span>
                  }
                />
              )}
              {overview.registeredBackends?.map((b) => {
                const canQuickSwitch =
                  canSwitchBackend &&
                  b.state === 'readonly' &&
                  (b.kind !== 'wg_oss' || Boolean(overview.backendConfig?.wgOssConfigured));
                return (
                  <SettingsRow
                    key={b.id}
                    label={b.label}
                    hint={`${b.identityKey}${b.bucket ? ` · 桶 ${b.bucket}` : ''} · 活跃对象 ${b.activeBlobCount} 个 (${formatStorageBytes(b.activeBlobBytes)}) · 待回收 ${b.orphanedBlobCount} 个`}
                    control={
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <ToneBadge
                          tone={
                            b.state === 'active'
                              ? 'success'
                              : b.state === 'readonly'
                                ? 'info'
                                : 'neutral'
                          }
                        >
                          {b.state === 'active'
                            ? '当前写入'
                            : b.state === 'readonly'
                              ? '待命可读'
                              : '已退役'}
                        </ToneBadge>
                        {canQuickSwitch && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={switchingBackendId !== null}
                            data-testid={`btn-activate-backend-${b.id}`}
                            onClick={() => void handleActivateRegisteredBackend(b)}
                          >
                            {switchingBackendId === b.id ? '切换中…' : '切换为当前写入'}
                          </Button>
                        )}
                      </div>
                    }
                  />
                );
              })}
            </SettingsGroup>
          )}

          <SettingsGroup title="内置虚拟文件空间 (VFS Spaces)">
            {overview.locations.map((loc) => (
              <SettingsRow
                key={loc.id}
                label={loc.name}
                hint={`${loc.id} · ${loc.readOnly ? '只读' : '读写'} · ${loc.activeFileCount} 个文件 (${formatStorageBytes(loc.activeBytes)})`}
                control={
                  <div className="flex flex-wrap items-center gap-2">
                    {!loc.enabled && <ToneBadge tone="neutral">已停用</ToneBadge>}
                    {renderStorageStatusBadge(loc.status)}
                  </div>
                }
              />
            ))}
          </SettingsGroup>

          {canManageBlobs && (
            <>
              <BlobMaintenanceSection
                sdk={sdk}
                metrics={overview.blobMetrics}
                onCompleted={loadOverview}
              />

              <BlobDestroySection sdk={sdk} onDestroyed={loadOverview} />
            </>
          )}
        </>
      )}
    </div>
  );
};
