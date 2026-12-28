import React from 'react';
import { serializeFileRefsForClipboard, type FileRef } from '@swhi/system-contracts';
import {
  cn,
  copyTextToClipboard,
  IconButton,
  MiddleTruncate,
  notify,
  ToneBadge,
} from '@swhi/system-ui';
import { Copy, Expand, FolderOpen } from '@swhi/system-ui/icons';
import { formatFileSize, getDocBadgeMeta } from './chat-format';
import { formatChatAccessTierShortLabel } from './FileSharePermissionBar';
import type { FileCardMeta } from './useFileMetadataCache';

interface AttachmentButtonProps {
  file: FileRef;
  meta?: FileCardMeta;
  sender?: string;
  draft?: boolean;
  onPreview: (file: FileRef) => void;
  onReveal?: (file: FileRef) => void;
}

export function AttachmentButton({ file, meta, sender, draft, onPreview, onReveal }: AttachmentButtonProps) {
  const name = meta?.name || '正在读取附件…';
  const doc = getDocBadgeMeta(meta?.extension || name);
  const version = file.revision.mode === 'pinned'
    ? meta?.version ? `固定 V${meta.version}` : '固定版本'
    : meta?.version ? `最新版 V${meta.version}` : '跟随最新';
  const issue = meta?.status === 'forbidden'
    ? (meta.deniedReason || '暂无访问权限（点击可申请）')
    : meta?.status === 'not_found' ? '文件或版本已不可用'
    : meta?.status === 'unavailable'
      ? (meta.unavailableReason === 'BLOB_DESTROYED'
          ? '该文件已按合规要求销毁'
          : meta.unavailableReason === 'VERSION_GONE'
            ? '锁定历史版本已失效'
            : '点击尝试预览')
      : '';
  const detail = [sender, issue || formatFileSize(meta?.sizeBytes), !issue && version]
    .filter(Boolean).join(' · ');
  const tierBadge = !draft && meta?.status === 'available'
    ? formatChatAccessTierShortLabel(meta.accessTier)
    : null;
  const canShowReveal = !draft && Boolean(onReveal) && meta?.status === 'available' && meta.canReveal === true;
  const canCopyFileRef = !draft && meta?.status === 'available';

  return (
    <div
      className={cn(
        'group/file flex min-w-0 items-center gap-1 rounded-lg transition-colors',
        draft
          ? 'flex-1'
          : 'w-full max-w-[380px] border border-border bg-card pr-1.5 hover:border-primary/50 hover:bg-accent'
      )}
    >
      <button
        type="button"
        data-ui-surface="custom-trigger"
        aria-label={`预览 ${name}，${detail}`}
        onClick={() => onPreview(file)}
        className={cn(
          'flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left focus-visible:ring-2 focus-visible:ring-ring',
          draft ? 'px-2 py-2 hover:bg-muted' : 'p-3'
        )}
      >
        <span aria-hidden className={cn('msg-doc-badge shrink-0 text-caption', doc.toneClass)}>
          {doc.ext}
        </span>
        <span className="min-w-0 flex-1 space-y-0.5">
          <span className="flex min-w-0 items-center gap-1.5">
            <MiddleTruncate
              text={name}
              className="block min-w-0 flex-1 text-control font-medium text-foreground"
            />
            {tierBadge ? <ToneBadge tone="warning">{tierBadge}</ToneBadge> : null}
          </span>
          <span className={cn('block truncate text-caption tabular', issue ? 'text-destructive' : 'text-muted-foreground')}>
            {detail}
          </span>
        </span>
        {!draft && <Expand className="size-4 shrink-0 text-muted-foreground group-hover/file:text-foreground" />}
      </button>
      {canCopyFileRef ? (
        <IconButton
          type="button"
          size="xs"
          variant="ghost"
          aria-label={`复制文件 ${name} 到粘贴板`}
          tooltip="复制文件到粘贴板"
          onClick={(e) => {
            e.stopPropagation();
            const payload = serializeFileRefsForClipboard([
              {
                fileRef: file,
                name: meta?.name,
                mimeType: meta?.mimeType,
                sizeBytes: meta?.sizeBytes,
              },
            ]);
            if (!payload) return;
            void copyTextToClipboard(payload).then((ok) => {
              notify.success(
                ok ? `已复制「${name}」到剪贴板` : `已记录「${name}」至系统粘贴板`
              );
            });
          }}
        >
          <Copy className="size-3.5 text-muted-foreground" />
        </IconButton>
      ) : null}
      {canShowReveal ? (
        <IconButton
          type="button"
          size="xs"
          variant="ghost"
          aria-label={`在文件中心定位 ${name}`}
          tooltip="在文件中心定位"
          onClick={(e) => {
            e.stopPropagation();
            onReveal?.(file);
          }}
        >
          <FolderOpen className="size-3.5 text-muted-foreground" />
        </IconButton>
      ) : null}
    </div>
  );
}
