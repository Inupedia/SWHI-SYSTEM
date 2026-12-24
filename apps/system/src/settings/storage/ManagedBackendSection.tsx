import React, { useEffect, useState } from 'react';
import type { PlatformSdk } from '@swhi/api-client/platform';
import type {
  ManagedStorageBackendKind,
  StorageAdminOverview,
  StorageConnectionTestResult,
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
    description: '直连院内独立 S3 / SeaweedFS / Ceph / MinIO 存储桶，访问密钥加密保存且前端不回显明文。',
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

  const [selected, setSelected] = useState<ManagedStorageBackendKind>(activeBackend);
  const [s3Endpoint, setS3Endpoint] = useState(cfg?.s3Endpoint ?? '');
  const [s3Bucket, setS3Bucket] = useState(cfg?.s3Bucket ?? '');
  const [s3Region, setS3Region] = useState(cfg?.s3Region ?? 'us-east-1');
  const [s3AccessKeyId, setS3AccessKeyId] = useState(cfg?.s3AccessKeyId ?? '');
  const [s3SecretAccessKey, setS3SecretAccessKey] = useState('');
  const [s3ForcePathStyle, setS3ForcePathStyle] = useState(cfg?.s3ForcePathStyle ?? true);

  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<StorageConnectionTestResult | null>(null);

  useEffect(() => {
    setSelected(overview.managedBackend);
    if (overview.backendConfig) {
      setS3Endpoint(overview.backendConfig.s3Endpoint ?? '');
      setS3Bucket(overview.backendConfig.s3Bucket ?? '');
      setS3Region(overview.backendConfig.s3Region ?? 'us-east-1');
      setS3AccessKeyId(overview.backendConfig.s3AccessKeyId ?? '');
      setS3ForcePathStyle(overview.backendConfig.s3ForcePathStyle);
      setS3SecretAccessKey('');
    }
  }, [overview.managedBackend, overview.backendConfig]);

  const buildPayload = () => ({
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
  });

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await sdk.admin.testAdminStorageBackend(buildPayload());
      setTestResult(res);
      if (res.ok) notify.success(res.message);
      else notify.error(res.message);
    } catch (err) {
      notify.error(messageOf(err, '存储引擎连通性测试失败'));
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setTestResult(null);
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
    <SettingsGroup title="系统托管存储引擎" description="选择新上传文件的存储位置，支持在线切换。">
      <div className="space-y-3 p-3">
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
                  setTestResult(null);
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
              </button>
            );
          })}
        </div>

        {selected === 's3' && (
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-border/70 bg-surface-secondary/30 p-3.5 @[32rem]/settings:grid-cols-2">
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
                placeholder={cfg?.s3HasSecretAccessKey ? '••••••••••••' : '输入访问私钥'}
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
        )}

        {testResult && (
          <div
            className={cn(
              'rounded-lg border px-3 py-2 text-caption',
              testResult.ok
                ? 'border-border bg-surface-secondary text-foreground'
                : 'border-destructive/30 bg-destructive/10 text-destructive'
            )}
          >
            {testResult.message}
            {testResult.capacityBytes !== undefined && (
              <span className="ml-2 text-muted-foreground tabular">
                （可用 {formatStorageBytes(testResult.availableBytes)} / 总计{' '}
                {formatStorageBytes(testResult.capacityBytes)}）
              </span>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-caption text-muted-foreground tabular">
            切换后仅对新上传文件生效；历史已上传文件按存储键前缀自动路由读取。单文件上限{' '}
            {formatStorageBytes(overview.maxUploadBytes)}。
          </span>
          <div className="flex w-full flex-wrap items-center gap-2 @[21rem]/settings:w-auto">
            <Button
              type="button"
              variant="outline"
              size="md"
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
              size="md"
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
