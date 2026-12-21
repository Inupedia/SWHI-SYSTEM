import React from 'react';
import type { FileRef } from '@swhi/system-contracts';
import { cn } from '@swhi/system-ui';
import { Expand } from '@swhi/system-ui/icons';
import { formatFileSize, getDocBadgeMeta } from './chat-format';
import type { FileCardMeta } from './useFileMetadataCache';

interface AttachmentButtonProps {
  file: FileRef;
  meta?: FileCardMeta;
  sender?: string;
  draft?: boolean;
  onPreview: (file: FileRef) => void;
}

export function AttachmentButton({ file, meta, sender, draft, onPreview }: AttachmentButtonProps) {
  const name = meta?.name || '正在读取附件…';
  const doc = getDocBadgeMeta(meta?.extension || name);
  const version = file.revision.mode === 'pinned'
    ? meta?.version ? `固定 V${meta.version}` : '固定版本'
    : meta?.version ? `最新版 V${meta.version}` : '跟随最新';
  const issue = meta?.status === 'forbidden' ? '暂无访问权限'
    : meta?.status === 'not_found' ? '文件或版本已不可用'
    : meta?.status === 'unavailable' ? '点击尝试预览' : '';
  const detail = [sender, issue || formatFileSize(meta?.sizeBytes), !issue && version]
    .filter(Boolean).join(' · ');

  return (
    <button
      type="button"
      title={`预览 ${name}`}
      aria-label={`预览 ${name}，${detail}`}
      onClick={() => onPreview(file)}
      className={cn(
        'group/file flex min-w-0 items-center gap-3 rounded-xl text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring',
        draft ? 'flex-1 px-2 py-2 hover:bg-muted' :
          'w-full max-w-[356px] border border-border bg-card p-3 hover:border-primary/50 hover:bg-accent'
      )}
    >
      <span aria-hidden className={cn('msg-doc-badge shrink-0 text-caption', doc.toneClass)}>
        {doc.ext}
      </span>
      <span className="min-w-0 flex-1 space-y-0.5">
        <span className="block truncate text-control font-medium text-foreground">{name}</span>
        <span className={cn('block truncate text-caption tabular', issue ? 'text-destructive' : 'text-muted-foreground')}>
          {detail}
        </span>
      </span>
      {!draft && <Expand className="size-4 shrink-0 text-muted-foreground group-hover/file:text-foreground" />}
    </button>
  );
}
