import React, { useState } from 'react';
import type {
  AdminLocateBlobsCursor,
  AdminLocateBlobsResult,
  AdminReconcileOrphansResult,
  StorageBlobMetrics,
} from '@swhi/system-contracts';
import type { PlatformSdk } from '@swhi/api-client/platform';
import {
  Button,
  SettingsGroup,
  SettingsRow,
  ToneBadge,
  messageOf,
  notify,
  useConfirm,
} from '@swhi/system-ui';

export interface BlobMaintenanceSectionProps {
  sdk: PlatformSdk;
  metrics?: StorageBlobMetrics;
  onCompleted: () => Promise<void> | void;
}

const MAX_LOCATE_PAGES_PER_RUN = 20;
const LOCATE_PAGE_SIZE = 500;

export const BlobMaintenanceSection: React.FC<BlobMaintenanceSectionProps> = ({
  sdk,
  metrics,
  onCompleted,
}) => {
  const confirm = useConfirm();
  const [locating, setLocating] = useState(false);
  const [locateResult, setLocateResult] = useState<AdminLocateBlobsResult | null>(null);
  const [reconciling, setReconciling] = useState(false);
  const [reconcileResult, setReconcileResult] = useState<AdminReconcileOrphansResult | null>(null);

  const unlocatedCount = metrics?.unlocatedBlobs ?? 0;
  const unhashedCount = metrics?.unhashedBlobs ?? 0;

  const handleLocate = async (dryRun: boolean) => {
    setLocating(true);
    try {
      let cursor: AdminLocateBlobsCursor | null = null;
      let scannedCount = 0;
      let locatedCount = 0;
      let ambiguousCount = 0;
      let missingCount = 0;
      const ambiguousKeys: string[] = [];
      const missingKeys: string[] = [];

      for (let page = 0; page < MAX_LOCATE_PAGES_PER_RUN; page += 1) {
        const res = await sdk.admin.locateAdminStorageBlobs({
          limit: LOCATE_PAGE_SIZE,
          dryRun,
          cursor,
        });
        scannedCount += res.scannedCount;
        locatedCount += res.locatedCount;
        ambiguousCount += res.ambiguousCount;
        missingCount += res.missingCount;
        if (ambiguousKeys.length < 50) {
          ambiguousKeys.push(...res.ambiguousKeys.slice(0, 50 - ambiguousKeys.length));
        }
        if (missingKeys.length < 50) {
          missingKeys.push(...res.missingKeys.slice(0, 50 - missingKeys.length));
        }
        cursor = res.nextCursor;
        if (!cursor || res.scannedCount === 0) break;
      }

      const aggregated: AdminLocateBlobsResult = {
        dryRun,
        scannedCount,
        locatedCount,
        ambiguousCount,
        missingCount,
        ambiguousKeys,
        missingKeys,
        nextCursor: cursor,
      };
      setLocateResult(aggregated);
      const moreNote = cursor ? '（仍有后续批次可继续探测）' : '';
      notify.success(
        dryRun
          ? `探测完成：扫描 ${scannedCount} 个存量对象，可唯一定位 ${locatedCount} 个${moreNote}`
          : `已归属定位 ${locatedCount} 个存量对象${moreNote}`
      );
      if (!dryRun && locatedCount > 0) {
        await onCompleted();
      }
    } catch (err) {
      notify.error(messageOf(err, '执行存量物理对象后端定位失败'));
    } finally {
      setLocating(false);
    }
  };

  const handleReconcile = async (dryRun: boolean) => {
    if (!dryRun) {
      const ok = await confirm({
        title: '确认清理超 24 小时无引用的孤儿物理文件？',
        description:
          '仅清理在本地卷与 S3 存储桶中无任何 fs_blobs 记录、无未完成上传会话且创建时间超过 24 小时安全窗口的游离物理对象。',
        confirmLabel: '确认清理孤儿对象',
        tone: 'danger',
      });
      if (!ok) return;
    }

    setReconciling(true);
    try {
      const res = await sdk.admin.reconcileAdminStorageOrphans({ dryRun });
      setReconcileResult(res);
      notify.success(
        dryRun
          ? `孤儿扫描完成：共发现 ${res.totalOrphansFound} 个超期无引用物理文件（未删除）`
          : `已清理 ${res.totalDeleted} 个超期无引用孤儿物理文件`
      );
      if (!dryRun && res.totalDeleted > 0) {
        await onCompleted();
      }
    } catch (err) {
      notify.error(messageOf(err, '执行物理存储孤儿对账失败'));
    } finally {
      setReconciling(false);
    }
  };

  return (
    <SettingsGroup
      title="存量对象纳管与孤儿文件对账维护"
      description="将升级前未绑定后端标识的历史对象收敛归属至对应存储池，并按 24 小时安全窗口巡检清理磁盘/S3 中无元数据的游离文件。"
    >
      <SettingsRow
        label="存量对象定位与指纹回填状态"
        hint={
          locateResult
            ? `最近一次${locateResult.dryRun ? '预演' : '执行'}：扫描 ${locateResult.scannedCount} 个 · 定位 ${locateResult.locatedCount} 个 · 多后端重名 ${locateResult.ambiguousCount} 个 · 缺失 ${locateResult.missingCount} 个${locateResult.nextCursor ? '（仍有后续批次）' : ''}`
            : '后台低优先级任务自动流式补算历史 SHA-256 指纹；可手动批量归属未标记后端的存量对象'
        }
        control={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <ToneBadge tone={unlocatedCount > 0 ? 'warning' : 'success'}>
              待定位后端 {unlocatedCount}
            </ToneBadge>
            <ToneBadge tone={unhashedCount > 0 ? 'info' : 'success'}>
              待回填指纹 {unhashedCount}
            </ToneBadge>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={locating}
              data-testid="storage-blob-locate-dryrun-btn"
              onClick={() => void handleLocate(true)}
            >
              {locating ? '探测中…' : '预演定位'}
            </Button>
            {unlocatedCount > 0 && (
              <Button
                type="button"
                size="sm"
                disabled={locating}
                data-testid="storage-blob-locate-apply-btn"
                onClick={() => void handleLocate(false)}
              >
                写入归属
              </Button>
            )}
          </div>
        }
      />
      <SettingsRow
        label="底层存储游离孤儿文件对账 (Orphan Reconcile)"
        hint={
          reconcileResult
            ? `最近一次${reconcileResult.dryRun ? '只读巡检' : '清理'}：巡检 ${reconcileResult.backends.length} 个后端 · 发现孤儿 ${reconcileResult.totalOrphansFound} 个 · 已清理 ${reconcileResult.totalDeleted} 个`
            : '默认仅执行只读 Dry-Run 对比（自动跳过 24 小时内新对象与活跃断点上传分片）'
        }
        control={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={reconciling}
              data-testid="storage-blob-reconcile-dryrun-btn"
              onClick={() => void handleReconcile(true)}
            >
              {reconciling ? '巡检中…' : '只读巡检'}
            </Button>
            {reconcileResult && reconcileResult.totalOrphansFound > 0 && reconcileResult.dryRun && (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={reconciling}
                data-testid="storage-blob-reconcile-clean-btn"
                onClick={() => void handleReconcile(false)}
              >
                清理 {reconcileResult.totalOrphansFound} 个孤儿
              </Button>
            )}
          </div>
        }
      />
    </SettingsGroup>
  );
};
