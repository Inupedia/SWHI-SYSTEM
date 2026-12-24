import React from 'react';
import { Button, Spinner, ToneBadge } from '@swhi/system-ui';
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  Eye,
  FileX,
  Lock,
  RefreshCw,
} from '@swhi/system-ui/icons';
import { formatBytes } from '../../file-handlers';
import type {
  AvailableReferenceResolution,
  UnavailableReferenceResolution,
} from './files-intent';

export type ReferenceUnavailableReason =
  | UnavailableReferenceResolution['reason']
  | 'INVALID'
  | 'ERROR';

export interface ReferenceUnavailableViewProps {
  reason: ReferenceUnavailableReason;
  message: string;
  resourceId?: string;
  versionId?: string;
  onRetry?: () => void;
  onBackToBrowse: () => void;
}

const REASON_COPY: Record<
  ReferenceUnavailableReason,
  { title: string; detail: string; badge: string; tone: 'danger' | 'warning' | 'neutral' }
> = {
  FORBIDDEN: {
    title: '无权访问此文件引用',
    detail: '文件引用本身不授予访问权限。请联系文件所有者或空间管理员为当前账号开通权限后重试。',
    badge: '无权访问 (FORBIDDEN)',
    tone: 'danger',
  },
  NOT_FOUND: {
    title: '文件不存在或已删除',
    detail: '目标文件可能已被移入回收站、彻底删除或存储对象缺失，当前无法打开。',
    badge: '文件不存在 (NOT_FOUND)',
    tone: 'neutral',
  },
  VERSION_GONE: {
    title: '锁定版本已失效，无法打开',
    detail: '该引用指向的固定历史版本已不存在或存储对象缺失。为保障数据与提资一致性，系统不会静默展示最新版。',
    badge: '锁定版本失效 (VERSION_GONE)',
    tone: 'warning',
  },
  BLOB_DESTROYED: {
    title: '文件已按合规要求销毁，无法打开',
    detail: '目标物理文件已由管理员按合规要求永久销毁，不再提供预览、下载或转存。',
    badge: '合规已销毁 (BLOB_DESTROYED)',
    tone: 'danger',
  },
  INVALID: {
    title: '文件引用参数无效',
    detail: '传入的文件引用格式不完整或版本标识不合法，无法定位目标文件。',
    badge: '参数无效',
    tone: 'warning',
  },
  ERROR: {
    title: '解析文件引用失败',
    detail: '与文件服务通信时发生异常，未做假数据回落，请检查网络或服务状态后重试。',
    badge: '服务异常',
    tone: 'danger',
  },
};

export const ReferenceUnavailableView: React.FC<ReferenceUnavailableViewProps> = ({
  reason,
  message,
  resourceId,
  versionId,
  onRetry,
  onBackToBrowse,
}) => {
  const copy = REASON_COPY[reason];
  const Icon =
    reason === 'FORBIDDEN'
      ? Lock
      : reason === 'VERSION_GONE'
        ? AlertTriangle
        : FileX;

  return (
    <div
      data-testid="reference-unavailable-view"
      data-reason={reason}
      role="alert"
      className="mx-auto my-auto flex max-w-lg flex-col items-center rounded-2xl border border-border bg-card p-6 text-center"
    >
      <div className="mb-3 grid size-12 place-items-center rounded-2xl bg-surface-secondary text-foreground">
        <Icon className="size-6" aria-hidden="true" />
      </div>
      <ToneBadge tone={copy.tone} className="mb-2">
        {copy.badge}
      </ToneBadge>
      <h2 className="text-detail-title font-semibold text-foreground">{copy.title}</h2>
      <p className="mt-2 text-body leading-relaxed text-muted-foreground">{copy.detail}</p>
      {message && (
        <p className="mt-1.5 text-caption text-muted-foreground break-all">{message}</p>
      )}
      {(resourceId || versionId) && (
        <dl className="mt-3 w-full space-y-1 rounded-lg border border-border/80 bg-surface-secondary/60 px-3 py-2 text-left text-caption text-muted-foreground">
          {resourceId && (
            <div className="flex gap-2">
              <dt className="shrink-0">资源 ID：</dt>
              <dd className="min-w-0 truncate font-mono" title={resourceId}>
                {resourceId}
              </dd>
            </div>
          )}
          {versionId && (
            <div className="flex gap-2">
              <dt className="shrink-0">锁定版本：</dt>
              <dd className="min-w-0 truncate font-mono" title={versionId}>
                {versionId}
              </dd>
            </div>
          )}
        </dl>
      )}
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        {onRetry && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="reference-unavailable-retry"
            onClick={onRetry}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            重新检查
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          data-testid="reference-unavailable-back"
          onClick={onBackToBrowse}
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          返回文件浏览
        </Button>
      </div>
    </div>
  );
};

export interface ReferenceRevealRestrictedViewProps {
  resolved: AvailableReferenceResolution;
  onPreview: () => void;
  onDownload: () => void;
  onBackToBrowse: () => void;
}

export const ReferenceRevealRestrictedView: React.FC<ReferenceRevealRestrictedViewProps> = ({
  resolved,
  onPreview,
  onDownload,
  onBackToBrowse,
}) => {
  const { metadata, actions, ref } = resolved;
  const canPreview = actions.includes('preview') || actions.includes('open');
  const canDownload = actions.includes('download');

  return (
    <div
      data-testid="reference-reveal-restricted-view"
      role="region"
      aria-label="共享文件定位受限说明"
      className="mx-auto my-auto flex max-w-lg flex-col items-center rounded-2xl border border-border bg-card p-6 text-center"
    >
      <div className="mb-3 grid size-12 place-items-center rounded-2xl bg-accent text-accent-foreground">
        <Lock className="size-6" aria-hidden="true" />
      </div>
      <ToneBadge tone="brand" className="mb-2">
        仅限文件访问 · 无目录浏览权
      </ToneBadge>
      <h2 className="text-detail-title font-semibold text-foreground break-all">{metadata.name}</h2>
      <p className="mt-2 text-body leading-relaxed text-muted-foreground">
        您当前通过直接共享访问此文件，暂无所在空间目录的浏览权限，无法在目录树中定位。您可以直接预览或下载该文件。
      </p>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-caption text-muted-foreground">
        <span className="tabular">{formatBytes(metadata.sizeBytes)}</span>
        <span>·</span>
        <span className="tabular">
          {ref.revision.mode === 'pinned' ? `锁定版本 V${metadata.version}` : `最新版本 V${metadata.version}`}
        </span>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        {canPreview && (
          <Button
            type="button"
            size="sm"
            data-testid="reference-restricted-preview"
            onClick={onPreview}
          >
            <Eye className="size-3.5" aria-hidden="true" />
            预览文件
          </Button>
        )}
        {canDownload && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="reference-restricted-download"
            onClick={onDownload}
          >
            <Download className="size-3.5" aria-hidden="true" />
            下载文件
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="reference-restricted-back"
          onClick={onBackToBrowse}
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          返回我的文件
        </Button>
      </div>
    </div>
  );
};

export const ReferenceResolvingView: React.FC = () => (
  <div
    data-testid="reference-resolving-view"
    role="status"
    className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-muted-foreground"
  >
    <Spinner className="size-5" aria-hidden="true" />
    <span className="text-control">正在实时核验文件权限与版本状态…</span>
  </div>
);
