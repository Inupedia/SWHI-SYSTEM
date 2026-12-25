import React, { useEffect, useMemo, useState } from 'react';
import type { PlatformSdk } from '@swhi/api-client/platform';
import type {
  StorageAdminOverview,
  UpdateManagedStorageBackendInput,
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
import { CheckCircle2, Cloud, Database, HardDrive, Play, Server } from '@swhi/system-ui/icons';
import { StorageRuntimeOverviewCard } from './StorageRuntimeOverviewCard';
import { formatStorageBytes } from './storage-format';

export interface ManagedBackendSectionProps {
  sdk: PlatformSdk;
  overview: StorageAdminOverview;
  onUpdated: (next: StorageAdminOverview) => void;
}

type StorageOptionKey = 'primary_s3' | 'wg_oss' | 'custom_s3' | 'posix';

function resolveActiveOptionKey(overview: StorageAdminOverview): StorageOptionKey {
  const cfg = overview.backendConfig;
  if (overview.managedBackend === 'wg_oss') return 'wg_oss';
  if (overview.managedBackend === 's3') {
    if (cfg?.primaryS3Configured && (cfg.activeS3Profile ?? 'primary') === 'primary') {
      return 'primary_s3';
    }
    return 'custom_s3';
  }
  return 'posix';
}

function hostFromUrl(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    return new URL(raw).host;
  } catch {
    return raw;
  }
}

export const ManagedBackendSection: React.FC<ManagedBackendSectionProps> = ({
  sdk,
  overview,
  onUpdated,
}) => {
  const cfg = overview.backendConfig;
  const primaryConfigured = Boolean(cfg?.primaryS3Configured);
  const activeOption = resolveActiveOptionKey(overview);
  const hasSavedCustomS3 = Boolean(
    cfg?.s3Configured && cfg.s3Endpoint && cfg.s3Bucket && cfg.s3HasSecretAccessKey
  );
  const customS3Host = hostFromUrl(cfg?.s3Endpoint);

  const [selected, setSelected] = useState<StorageOptionKey>(activeOption);
  const [editingS3Form, setEditingS3Form] = useState(!hasSavedCustomS3);
  const [s3Endpoint, setS3Endpoint] = useState(cfg?.s3Endpoint ?? '');
  const [s3Bucket, setS3Bucket] = useState(cfg?.s3Bucket ?? '');
  const [s3Region, setS3Region] = useState(cfg?.s3Region ?? 'us-east-1');
  const [s3AccessKeyId, setS3AccessKeyId] = useState(cfg?.s3AccessKeyId ?? '');
  const [s3SecretAccessKey, setS3SecretAccessKey] = useState('');
  const [s3ForcePathStyle, setS3ForcePathStyle] = useState(cfg?.s3ForcePathStyle ?? true);

  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSelected(resolveActiveOptionKey(overview));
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
  }, [overview]);

  const visibleOptions = useMemo(() => {
    const items: Array<{
      key: StorageOptionKey;
      testId: string;
      title: string;
      tag: string;
      tagTone: 'info' | 'warning' | 'neutral';
      description: string;
      meta: string;
      icon: typeof Cloud;
      disabled?: boolean;
    }> = [];

    if (primaryConfigured) {
      items.push({
        key: 'primary_s3',
        testId: 'storage-backend-option-primary_s3',
        title: '平台默认主存储 (9000)',
        tag: '推荐默认',
        tagTone: 'info',
        description:
          '全院默认云盘与项目文件主存储池（21.83 TB），内置服务凭据，无需重填密钥即可一键切回。',
        meta: `主节点：${cfg?.primaryS3EndpointHost ?? '10.20.124.11:9000'} · 桶 ${cfg?.primaryS3Bucket ?? 'swhi-files'}`,
        icon: Database,
      });
    }

    items.push({
      key: 'wg_oss',
      testId: 'storage-backend-option-wg_oss',
      title: '企业网关存储 (wg-api)',
      tag: '应急备用',
      tagTone: 'warning',
      description:
        '连接院内 wg-api 对象存储网关，仅在默认 9000 主存储维护或网络故障期间作为应急切换兜底。',
      meta: `应急网关：${cfg?.wgOssEndpointHost ?? '未配置 ENTERPRISE_BASE_URL'}`,
      icon: Cloud,
      disabled: Boolean(cfg && !cfg.wgOssConfigured),
    });

    items.push({
      key: 'custom_s3',
      testId: 'storage-backend-option-s3',
      title: '直连 S3（部门独立服务器）',
      tag: hasSavedCustomS3 ? '已保存配置' : '部门扩展',
      tagTone: hasSavedCustomS3 ? 'info' : 'neutral',
      description:
        '供接入其他部门自建的 S3 / MinIO 存储服务器；独立槽位加密保存参数，不会覆盖默认 9000 主存储。',
      meta: hasSavedCustomS3
        ? `已绑定：${customS3Host} · 桶 ${cfg?.s3Bucket}`
        : '独立槽位：支持接入其他部门自有存储服务器',
      icon: Server,
    });

    if (!primaryConfigured || activeOption === 'posix') {
      items.push({
        key: 'posix',
        testId: 'storage-backend-option-posix',
        title: '本机持久卷 (POSIX)',
        tag: '开发本地卷',
        tagTone: 'neutral',
        description: '写入当前应用服务器本地目录，仅用于本地离线开发调试。',
        meta: '本地容器持久卷',
        icon: HardDrive,
      });
    }

    return items;
  }, [activeOption, cfg, customS3Host, hasSavedCustomS3, primaryConfigured]);

  const buildPayload = (): UpdateManagedStorageBackendInput => {
    if (selected === 'primary_s3') {
      return { activeBackend: 's3', s3Profile: 'primary' };
    }
    if (selected === 'wg_oss') {
      return { activeBackend: 'wg_oss' };
    }
    if (selected === 'posix') {
      return { activeBackend: 'posix' };
    }
    if (hasSavedCustomS3 && !editingS3Form) {
      return { activeBackend: 's3', s3Profile: 'custom' };
    }
    return {
      activeBackend: 's3',
      s3Profile: 'custom',
      s3: {
        endpoint: s3Endpoint.trim(),
        bucket: s3Bucket.trim(),
        region: s3Region.trim() || 'us-east-1',
        accessKeyId: s3AccessKeyId.trim(),
        ...(s3SecretAccessKey.trim() ? { secretAccessKey: s3SecretAccessKey.trim() } : {}),
        forcePathStyle: s3ForcePathStyle,
      },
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
      description="默认走 10.20.124.11:9000 主存储（21.83 TB），wg-api 仅作应急兜底，同时保留独立直连 S3 槽位供接入其他部门自有服务器。"
    >
      <div className="space-y-3 p-3">
        <StorageRuntimeOverviewCard overview={overview} />
        <div
          className={cn(
            'grid grid-cols-1 gap-2.5',
            visibleOptions.length === 4 ? '@[58rem]/settings:grid-cols-2' : '@[58rem]/settings:grid-cols-3'
          )}
        >
          {visibleOptions.map((opt) => {
            const Icon = opt.icon;
            const isSelected = selected === opt.key;
            const isActive = activeOption === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                aria-pressed={isSelected}
                disabled={Boolean(opt.disabled)}
                onClick={() => setSelected(opt.key)}
                data-testid={opt.testId}
                className={cn(
                  'flex min-w-0 flex-col items-start gap-2 rounded-xl border p-3.5 [overflow-wrap:anywhere] text-left transition-colors',
                  isSelected
                    ? 'border-primary bg-primary/8'
                    : 'border-border/70 bg-surface-secondary/40 hover:border-border',
                  opt.disabled && 'cursor-not-allowed opacity-55'
                )}
              >
                <div className="flex w-full flex-col items-start gap-2 @[21rem]/settings:flex-row @[21rem]/settings:flex-wrap @[21rem]/settings:items-center @[21rem]/settings:justify-between">
                  <span className="inline-flex items-center gap-2 text-control font-semibold text-foreground">
                    <Icon className="shrink-0" size={15} aria-hidden="true" />
                    {opt.title}
                  </span>
                  {isActive ? (
                    <ToneBadge tone="success">当前生效</ToneBadge>
                  ) : (
                    <ToneBadge tone={opt.tagTone}>{opt.tag}</ToneBadge>
                  )}
                </div>
                <p className="text-caption text-muted-foreground">{opt.description}</p>
                <span className="text-caption text-foreground/80">{opt.meta}</span>
              </button>
            );
          })}
        </div>

        {selected === 'custom_s3' && hasSavedCustomS3 && !editingS3Form && (
          <div
            data-testid="saved-s3-summary-bar"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-surface-secondary/35 px-3.5 py-2.5"
          >
            <div className="space-y-0.5 text-caption">
              <div className="font-medium text-foreground">
                已保存部门直连 S3：{cfg?.s3Endpoint} · 桶{' '}
                <span className="font-semibold">{cfg?.s3Bucket}</span>
              </div>
              <div className="text-muted-foreground">
                账号 {cfg?.s3AccessKeyId} · 私钥已独立加密保存（不影响默认 9000 主存储），可直接测试或切换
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

        {selected === 'custom_s3' && (!hasSavedCustomS3 || editingS3Form) && (
          <div className="space-y-3 rounded-xl border border-border/70 bg-surface-secondary/30 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-caption text-muted-foreground">
                填写其他部门自有 S3 / MinIO 服务器的连接参数；该配置存储在独立扩展槽位，不会覆盖平台默认 9000 主存储。
              </span>
              {hasSavedCustomS3 && (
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
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 @[32rem]/settings:grid-cols-2">
              <label className="space-y-1">
                <span className="text-caption font-medium text-foreground">部门 S3 Endpoint 地址</span>
                <Input
                  value={s3Endpoint}
                  onChange={(e) => setS3Endpoint(e.target.value)}
                  placeholder="http://10.20.x.x:9000（其他部门自有服务器）"
                />
              </label>
              <label className="space-y-1">
                <span className="text-caption font-medium text-foreground">存储桶名称 (Bucket)</span>
                <Input
                  value={s3Bucket}
                  onChange={(e) => setS3Bucket(e.target.value)}
                  placeholder="dept-files"
                />
              </label>
              <label className="space-y-1">
                <span className="text-caption font-medium text-foreground">Access Key ID</span>
                <Input
                  value={s3AccessKeyId}
                  onChange={(e) => setS3AccessKeyId(e.target.value)}
                  placeholder="输入部门服务器访问公钥"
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
                  placeholder={
                    cfg?.s3HasSecretAccessKey ? '已加密保存（留空自动复用）' : '输入部门服务器访问私钥'
                  }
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
              {saving ? '保存中…' : selected === activeOption ? '保存当前配置' : '切换并生效'}
            </Button>
          </div>
        </div>
      </div>
    </SettingsGroup>
  );
};
