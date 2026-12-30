import React, { useMemo, useState, type FormEvent } from 'react';
import type { PlatformSdk } from '@swhi/api-client/platform';
import {
  StorageAdminOverviewSchema,
  type StorageAdminOverview,
} from '@swhi/system-contracts';
import {
  Button,
  Input,
  SelectControl,
  SettingsGroup,
  SettingsRow,
  Switch,
  ToneBadge,
  messageOf,
  notify,
} from '@swhi/system-ui';
import { Database, FolderTree, Plus } from '@swhi/system-ui/icons';
import { formatStorageBytes, renderStorageStatusBadge } from './storage-format';

const FOLLOW_DEFAULT_BACKEND = '__default__';

const DOMAIN_BUCKET_PRESETS = [
  { bucket: 'swhi-core', label: '核心项目与知识存储桶 (swhi-core)' },
  { bucket: 'swhi-workspace', label: '个人与协同工作区存储桶 (swhi-workspace)' },
  { bucket: 'swhi-datahub', label: '数据中台专项存储桶 (swhi-datahub)' },
];

export interface DomainBucketsRoutingSectionProps {
  sdk: PlatformSdk;
  overview: StorageAdminOverview;
  canSwitchBackend: boolean;
  onUpdated: (next: StorageAdminOverview) => void;
}

export const DomainBucketsRoutingSection: React.FC<DomainBucketsRoutingSectionProps> = ({
  sdk,
  overview,
  canSwitchBackend,
  onUpdated,
}) => {
  const [bucketName, setBucketName] = useState('');
  const [bucketLabel, setBucketLabel] = useState('');
  const [setAsDefault, setSetAsDefault] = useState(false);
  const [creatingBucket, setCreatingBucket] = useState(false);
  const [bindingLocId, setBindingLocId] = useState<string | null>(null);
  const [draftLocBackends, setDraftLocBackends] = useState<Record<string, string>>({});

  const activeBackends = useMemo(
    () => (overview.registeredBackends ?? []).filter((b) => b.state === 'active'),
    [overview.registeredBackends]
  );

  const canProvisionS3Buckets =
    canSwitchBackend &&
    Boolean(overview.backendConfig?.primaryS3Configured || overview.backendConfig?.s3Configured);

  const spaceBackendOptions = useMemo(
    () => [
      { value: FOLLOW_DEFAULT_BACKEND, label: '跟随平台全局默认写入桶' },
      ...activeBackends.map((b) => ({
        value: b.id,
        label: `${b.label}${b.bucket ? ` (${b.bucket})` : ''}${b.isDefault ? ' · 默认' : ''}`,
      })),
    ],
    [activeBackends]
  );

  const handleRegisterBucket = async (e: FormEvent) => {
    e.preventDefault();
    const cleanBucket = bucketName.trim().toLowerCase();
    if (!cleanBucket) return;
    setCreatingBucket(true);
    try {
      const res = await sdk.admin.registerAdminDomainS3Backend({
        bucket: cleanBucket,
        ...(bucketLabel.trim() ? { label: bucketLabel.trim() } : {}),
        usePrimaryCredentials: true,
        setAsDefault,
      });
      const parsed = StorageAdminOverviewSchema.safeParse(res);
      if (parsed.success) onUpdated(parsed.data);
      setBucketName('');
      setBucketLabel('');
      setSetAsDefault(false);
      notify.success(`业务域存储桶「${cleanBucket}」已创建并激活（自动配置 2 天分片清理生命周期）`);
    } catch (err) {
      notify.error(messageOf(err, `创建或注册存储桶「${cleanBucket}」失败`));
    } finally {
      setCreatingBucket(false);
    }
  };

  const handleBindLocationBackend = async (locationId: string, currentBackendId?: string | null) => {
    const chosen =
      draftLocBackends[locationId] ?? (currentBackendId || FOLLOW_DEFAULT_BACKEND);
    setBindingLocId(locationId);
    try {
      const res = await sdk.admin.updateAdminLocationStoragePolicy({
        path: { locationId },
        body: {
          storageBackendId: chosen === FOLLOW_DEFAULT_BACKEND ? null : chosen,
        },
      });
      const parsed = StorageAdminOverviewSchema.safeParse(res);
      if (parsed.success) onUpdated(parsed.data);
      setDraftLocBackends((prev) => {
        const next = { ...prev };
        delete next[locationId];
        return next;
      });
      notify.success(`已更新空间「${locationId}」的存储分桶策略`);
    } catch (err) {
      notify.error(messageOf(err, `更新空间「${locationId}」存储分桶失败`));
    } finally {
      setBindingLocId(null);
    }
  };

  return (
    <>
      <SettingsGroup
        title="多业务域存储桶与虚拟空间分流路由 (Multi-Bucket Architecture)"
        description="按业务域隔离 MinIO 物理存储桶（核心工程项目与知识库 / 个人云盘与协同附件 / 数据中台并列空间及专项目录子树），内容寻址去重按桶严格物理隔离，浏览器零直连 S3。"
      >
        {canProvisionS3Buckets && (
          <form
            onSubmit={handleRegisterBucket}
            data-testid="domain-bucket-register-form"
            className="space-y-2.5 border-b border-border/70 bg-surface-secondary/25 p-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-control font-semibold text-foreground">
                <Database size={14} aria-hidden="true" />
                在主 MinIO 集群新建 / 激活业务域存储桶
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {DOMAIN_BUCKET_PRESETS.map((preset) => (
                  <Button
                    key={preset.bucket}
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={creatingBucket}
                    onClick={() => {
                      setBucketName(preset.bucket);
                      setBucketLabel(preset.label);
                    }}
                  >
                    填入 {preset.bucket}
                  </Button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 @[48rem]/settings:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto_auto] @[48rem]/settings:items-center">
              <Input
                aria-label="新存储桶名称"
                placeholder="桶名称（小写字母数字与短横线，如 swhi-datahub）"
                value={bucketName}
                disabled={creatingBucket}
                onChange={(e) => setBucketName(e.target.value)}
              />
              <Input
                aria-label="存储桶显示名称"
                placeholder="显示名称（如 数据中台专项存储桶）"
                value={bucketLabel}
                disabled={creatingBucket}
                onChange={(e) => setBucketLabel(e.target.value)}
              />
              <label className="inline-flex cursor-pointer items-center gap-2 text-caption text-foreground">
                <Switch
                  checked={setAsDefault}
                  disabled={creatingBucket}
                  onCheckedChange={setSetAsDefault}
                />
                设为全局默认桶
              </label>
              <Button
                type="submit"
                size="sm"
                disabled={creatingBucket || !bucketName.trim()}
                data-testid="btn-register-domain-bucket"
              >
                <Plus size={14} aria-hidden="true" />
                {creatingBucket ? '创建中…' : '创建并激活'}
              </Button>
            </div>
          </form>
        )}

        {overview.locations.map((loc) => {
          const currentVal = loc.storageBackendId || FOLLOW_DEFAULT_BACKEND;
          const selectedVal = draftLocBackends[loc.id] ?? currentVal;
          const effectiveBucketLabel = loc.storageBucket
            ? `专属分桶 ${loc.storageBucket}`
            : overview.s3Bucket
              ? `跟随默认桶 (${overview.s3Bucket})`
              : '跟随全局默认引擎';
          const canBindLoc =
            canSwitchBackend &&
            !loc.readOnly &&
            loc.id.startsWith('space.') &&
            activeBackends.length > 0;

          return (
            <SettingsRow
              key={loc.id}
              label={loc.name}
              hint={`${loc.id} · ${loc.readOnly ? '只读' : '读写'} · ${loc.activeFileCount} 个文件 (${formatStorageBytes(loc.activeBytes)}) · ${effectiveBucketLabel}`}
              control={
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {loc.storageBucket && (
                    <ToneBadge tone="info">桶 {loc.storageBucket}</ToneBadge>
                  )}
                  {!loc.enabled && <ToneBadge tone="neutral">已停用</ToneBadge>}
                  {renderStorageStatusBadge(loc.status)}
                  {canBindLoc && (
                    <div className="flex items-center gap-1.5">
                      <SelectControl
                        label={`${loc.name}目标存储桶`}
                        width="compact"
                        controlSize="sm"
                        value={selectedVal}
                        disabled={bindingLocId !== null}
                        onChange={(val) =>
                          setDraftLocBackends((prev) => ({ ...prev, [loc.id]: val }))
                        }
                        options={spaceBackendOptions}
                      />
                      {selectedVal !== currentVal && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={bindingLocId !== null}
                          data-testid={`btn-bind-location-bucket-${loc.id}`}
                          onClick={() =>
                            void handleBindLocationBackend(loc.id, loc.storageBackendId)
                          }
                        >
                          {bindingLocId === loc.id ? '保存中…' : '应用分桶'}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              }
            />
          );
        })}
      </SettingsGroup>

      <SettingsGroup
        title="独立分桶与配额目录子树 (Subtree Bucket & Quota Routing)"
        description="支持在空间级分桶（如「数据中台 → swhi-datahub」、「项目空间 → swhi-core」）之上，将任意空间内的特定目录子树单独路由至独立 MinIO 存储桶并设置专属容量配额。可在「文件中心 → 选中文件夹 → 权限、分桶与安全策略」中配置。"
      >
        {overview.routedSubtrees && overview.routedSubtrees.length > 0 ? (
          overview.routedSubtrees.map((sub) => {
            const locName =
              overview.locations.find((l) => l.id === sub.locationId)?.name ?? sub.locationId;
            return (
              <SettingsRow
                key={sub.nodeId}
                label={`${locName} · ${sub.virtualPath}`}
                hint={`活跃文件 ${sub.activeFileCount} 个 · 已占用 ${formatStorageBytes(sub.usedBytes)}${
                  typeof sub.quotaBytes === 'number' && sub.quotaBytes > 0
                    ? ` / 配额上限 ${formatStorageBytes(sub.quotaBytes)}`
                    : ''
                }`}
                control={
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    {sub.storageBucket ? (
                      <ToneBadge tone="info">专属桶：{sub.storageBucket}</ToneBadge>
                    ) : (
                      sub.storageBackendLabel && (
                        <ToneBadge tone="info">{sub.storageBackendLabel}</ToneBadge>
                      )
                    )}
                    {typeof sub.quotaBytes === 'number' && sub.quotaBytes > 0 && (
                      <ToneBadge tone="brand">
                        配额 {formatStorageBytes(sub.quotaBytes)}
                      </ToneBadge>
                    )}
                  </div>
                }
              />
            );
          })
        ) : (
          <div className="flex items-center gap-2 px-4 py-3 text-caption text-muted-foreground">
            <FolderTree size={14} aria-hidden="true" />
            <span>
              当前暂无绑定独立存储桶或独立配额的文件夹子树；可在任意空间内为专项业务目录单独绑定专属存储桶与容量配额。
            </span>
          </div>
        )}
      </SettingsGroup>
    </>
  );
};
