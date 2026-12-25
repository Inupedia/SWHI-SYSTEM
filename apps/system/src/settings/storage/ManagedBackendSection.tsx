import React, { useEffect, useState } from 'react';
import type { PlatformSdk } from '@swhi/api-client/platform';
import type {
  ManagedStorageBackendKind,
  StorageAdminOverview,
} from '@swhi/system-contracts';
import {
  Button,
  Input,
  SettingsGroup,
  Switch,
  ToneBadge,
  cn,
  messageOf,
  notify,
} from '@swhi/system-ui';
import { CheckCircle2, Cloud, Database, HardDrive, Play } from '@swhi/system-ui/icons';
import { StorageRuntimeOverviewCard } from './StorageRuntimeOverviewCard';
import { formatStorageBytes } from './storage-format';

export interface ManagedBackendSectionProps {
  sdk: PlatformSdk;
  overview: StorageAdminOverview;
  onUpdated: (next: StorageAdminOverview) => void;
}

const BACKEND_OPTIONS: Array<{
  kind: ManagedStorageBackendKind;
  title: string;
  tag: string;
  description: string;
  icon: typeof Cloud;
}> = [
  {
    kind: 'wg_oss',
    title: '企业对象存储 (wg-api)',
    tag: '推荐默认',
    description: '连接院内 wg-api 对象存储网关，新上传文件统一归集至企业存储并与项目管理共享附件标识。',
    icon: Cloud,
  },
  {
    kind: 's3',
    title: '直连 S3 兼容对象存储',
    tag: '独立桶',
    description: '直连院内独立 S3 / SeaweedFS / Ceph / MinIO 存储桶，访问密钥加密保存且支持一键无缝切回。',
    icon: Database,
  },
  {
    kind: 'posix',
    title: '本机持久卷 (POSIX)',
    tag: '仅应急兜底',
    description: '写入当前服务器本地托管目录，适用于单机开发或内网网关维护期间的临时兜底。',
    icon: HardDrive,
  },
];

export const ManagedBackendSection: React.FC<ManagedBackendSectionProps> = ({
  sdk,
  overview,
  onUpdated,
}) => {
  const cfg = overview.backendConfig;
  const activeBackend = overview.managedBackend;
  const hasSavedS3 = Boolean(
    cfg?.s3Configured && cfg.s3Endpoint && cfg.s3Bucket && cfg.s3HasSecretAccessKey
  );

  const [selected, setSelected] = useState<ManagedStorageBackendKind>(activeBackend);
  const [editingS3Form, setEditingS3Form] = useState(!hasSavedS3);
  const [s3Endpoint, setS3Endpoint] = useState(cfg?.s3Endpoint ?? '');
  const [s3Bucket, setS3Bucket] = useState(cfg?.s3Bucket ?? '');
  const [s3Region, setS3Region] = useState(cfg?.s3Region ?? 'us-east-1');
  const [s3AccessKeyId, setS3AccessKeyId] = useState(cfg?.s3AccessKeyId ?? '');
  const [s3SecretAccessKey, setS3SecretAccessKey] = useState('');
  const [s3ForcePathStyle, setS3ForcePathStyle] = useState(cfg?.s3ForcePathStyle ?? true);

  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSelected(overview.managedBackend);
    if (overview.backendConfig) {
      setS3Endpoint(overview.backendConfig.s3Endpoint ?? '');
      setS3Bucket(overview.backendConfig.s3Bucket ?? '');
      setS3Region(overview.backendConfig.s3Region ?? 'us-east-1');
      setS3AccessKeyId(overview.backendConfig.s3AccessKeyId ?? '');
      setS3ForcePathStyle(overview.backendConfig.s3ForcePathStyle);
      setS3SecretAccessKey('');
      setEditingS3Form(
        !(
          overview.backendConfig.s3Configured &&
          overview.backendConfig.s3Endpoint &&
          overview.backendConfig.s3Bucket &&
          overview.backendConfig.s3HasSecretAccessKey
        )
      );
    }
  }, [overview.managedBackend, overview.backendConfig]);

  const buildPayload = () => {
    if (selected === 's3' && hasSavedS3 && !editingS3Form) {
      return { activeBackend: 's3' as const };
    }
    return {
      activeBackend: selected,
      ...(selected === 's3'
        ? {
            s3: {
              endpoint: s3Endpoint.trim(),
              bucket: s3Bucket.trim(),
              region: s3Region.trim() || 'us-east-1',
              accessKeyId: s3AccessKeyId.trim(),
              ...(s3SecretAccessKey.trim() ? { secretAccessKey: s3SecretAccessKey.trim() } : {}),
              forcePathStyle: s3ForcePathStyle,
            },
          }
        : {}),
    };
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      const res = await sdk.admin.testAdminStorageBackend(buildPayload());
      const pctText =
        typeof res.usagePercent === 'number' ? ` · 使用率 ${res.usagePercent.toFixed(2)}%` : '';
      const description =
        res.capacityBytes !== undefined
          ? `可用 ${formatStorageBytes(res.availableBytes)} / 总计 ${formatStorageBytes(res.capacityBytes)}${pctText}`
          : undefined;
      if (res.ok) notify.success(res.message, description ? { description } : undefined);
      else notify.error(res.message, description ? { description } : undefined);
    } catch (err) {
      notify.error(messageOf(err, '存储引擎连通性测试失败'));
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const nextOverview = await sdk.admin.updateAdminStorageBackend(buildPayload());
      onUpdated(nextOverview as StorageAdminOverview);
      notify.success('托管存储引擎配置已更新并立即生效');
    } catch (err) {
      notify.error(messageOf(err, '切换托管存储引擎失败'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsGroup
      title="系统托管存储引擎"
      description="选择新上传文件的存储位置，支持在线切换并实时查看存储容量与使用率。"
    >
      <div className="space-y-3 p-3">
        <StorageRuntimeOverviewCard overview={overview} />
        <div className="grid grid-cols-1 gap-2.5 @[58rem]/settings:grid-cols-3">
          {BACKEND_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const isSelected = selected === opt.kind;
            const isActive = activeBackend === opt.kind;
            const wgUnavailable = opt.kind === 'wg_oss' && cfg && !cfg.wgOssConfigured;
            return (
              <button
                key={opt.kind}
                type="button"
                aria-pressed={isSelected}
                disabled={Boolean(wgUnavailable)}
                onClick={() => {
                  setSelected(opt.kind);
                }}
                data-testid={`storage-backend-option-${opt.kind}`}
                className={cn(
                  'flex min-w-0 flex-col items-start gap-2 rounded-xl border p-3.5 [overflow-wrap:anywhere] text-left transition-colors',
                  isSelected
                    ? 'border-primary bg-primary/8'
                    : 'border-border/70 bg-surface-secondary/40 hover:border-border',
                  wgUnavailable && 'cursor-not-allowed opacity-55'
                )}
              >
                <div className="flex w-full flex-col items-start gap-2 @[21rem]/settings:flex-row @[21rem]/settings:flex-wrap @[21rem]/settings:items-center @[21rem]/settings:justify-between">
                  <span className="inline-flex items-center gap-2 text-control font-semibold text-foreground">
                    <Icon className="shrink-0" size={15} aria-hidden="true" />
                    {opt.title}
                  </span>
                  {isActive ? (
                    <ToneBadge tone="success">当前生效</ToneBadge>
                  ) : opt.kind === 's3' && hasSavedS3 ? (
                    <ToneBadge tone="info">已保存配置</ToneBadge>
                  ) : (
                    <ToneBadge tone="neutral">{opt.tag}</ToneBadge>
                  )}
                </div>
                <p className="text-caption text-muted-foreground">{opt.description}</p>
                {opt.kind === 'wg_oss' && (
                  <span className="text-caption text-foreground/80">
                    网关：{cfg?.wgOssEndpointHost ?? '未配置 ENTERPRISE_BASE_URL'}
                  </span>
                )}
                {opt.kind === 's3' && hasSavedS3 && (
                  <span className="text-caption text-foreground/80">
                    已绑定：{overview.s3EndpointHost ?? cfg?.s3Endpoint} · 桶 {cfg?.s3Bucket}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {selected === 's3' && hasSavedS3 && !editingS3Form && (
          <div
            data-testid="saved-s3-summary-bar"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-surface-secondary/35 px-3.5 py-2.5"
          >
            <div className="space-y-0.5 text-caption">
              <div className="font-medium text-foreground">
                已保存 S3 / MinIO 存储：{cfg?.s3Endpoint} · 桶{' '}
                <span className="font-semibold">{cfg?.s3Bucket}</span>
              </div>
              <div className="text-muted-foreground">
                账号 {cfg?.s3AccessKeyId} · 访问私钥已加密保存，无需重填可直接点击右下角「切换并生效」切回
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditingS3Form(true)}
            >
              修改连接参数
            </Button>
          </div>
        )}

        {selected === 's3' && (!hasSavedS3 || editingS3Form) && (
          <div className="space-y-3 rounded-xl border border-border/70 bg-surface-secondary/30 p-3.5">
            {hasSavedS3 && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-caption text-muted-foreground">
                  如无需更换节点或存储桶，保留私钥留空即可直接复用已保存的加密密钥。
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setS3Endpoint(cfg?.s3Endpoint ?? '');
                    setS3Bucket(cfg?.s3Bucket ?? '');
                    setS3Region(cfg?.s3Region ?? 'us-east-1');
                    setS3AccessKeyId(cfg?.s3AccessKeyId ?? '');
                    setS3ForcePathStyle(cfg?.s3ForcePathStyle ?? true);
                    setS3SecretAccessKey('');
                    setEditingS3Form(false);
                  }}
                >
                  使用已保存配置
                </Button>
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 @[32rem]/settings:grid-cols-2">
              <label className="space-y-1">
                <span className="text-caption font-medium text-foreground">S3 Endpoint 地址</span>
                <Input
                  value={s3Endpoint}
                  onChange={(e) => setS3Endpoint(e.target.value)}
                  placeholder="http://10.20.x.x:9000"
                />
              </label>
              <label className="space-y-1">
                <span className="text-caption font-medium text-foreground">存储桶名称 (Bucket)</span>
                <Input
                  value={s3Bucket}
                  onChange={(e) => setS3Bucket(e.target.value)}
                  placeholder="swhi-files"
                />
              </label>
              <label className="space-y-1">
                <span className="text-caption font-medium text-foreground">Access Key ID</span>
                <Input
                  value={s3AccessKeyId}
                  onChange={(e) => setS3AccessKeyId(e.target.value)}
                  placeholder="输入访问公钥"
                />
              </label>
              <label className="space-y-1">
                <span className="text-caption font-medium text-foreground">
                  Secret Access Key {cfg?.s3HasSecretAccessKey ? '（已加密保存，留空保持不变）' : ''}
                </span>
                <Input
                  type="password"
                  value={s3SecretAccessKey}
                  onChange={(e) => setS3SecretAccessKey(e.target.value)}
                  placeholder={cfg?.s3HasSecretAccessKey ? '已加密保存（留空自动复用）' : '输入访问私钥'}
                />
              </label>
              <label className="space-y-1">
                <span className="text-caption font-medium text-foreground">区域 (Region)</span>
                <Input
                  value={s3Region}
                  onChange={(e) => setS3Region(e.target.value)}
                  placeholder="us-east-1"
                />
              </label>
              <div className="flex items-center justify-between gap-3 @[32rem]/settings:pt-5">
                <span className="text-caption text-foreground">启用 Path-Style 寻址（内网对象存储推荐开启）</span>
                <Switch checked={s3ForcePathStyle} onCheckedChange={setS3ForcePathStyle} />
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-caption text-muted-foreground tabular">
            切换后仅对新上传文件生效；历史已上传文件按后端注册表自动直达读取。单文件上限{' '}
            {formatStorageBytes(overview.maxUploadBytes)}。
          </span>
          <div className="flex w-full flex-wrap items-center gap-2 @[21rem]/settings:w-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="grow @[21rem]/settings:grow-0"
              disabled={testing || saving}
              onClick={() => void handleTest()}
            >
              <Play size={13} aria-hidden="true" />
              {testing ? '探测中…' : '测试连通性'}
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              className="grow @[21rem]/settings:grow-0"
              disabled={saving || testing}
              onClick={() => void handleSave()}
              data-testid="btn-apply-storage-backend"
            >
              <CheckCircle2 size={14} aria-hidden="true" />
              {saving ? '保存中…' : selected === activeBackend ? '保存当前配置' : '切换并生效'}
            </Button>
          </div>
        </div>
      </div>
    </SettingsGroup>
  );
};
