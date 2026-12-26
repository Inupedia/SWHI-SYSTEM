import React from 'react';
import {
  Button,
  CloseButton,
  MiddleTruncate,
  PreviewModal,
  ScrollArea,
  ToneBadge,
} from '@swhi/system-ui';
import {
  ClipboardPaste,
  Copy,
  ExternalLink,
  FolderOpen,
  Pin,
  PinOff,
} from '@swhi/system-ui/icons';
import {
  CLIPBOARD_KIND_LABELS,
  formatCardMetaSummary,
  formatClipByteSize,
  type ClipboardDisplayCard,
} from './clipboard-presentation';

export interface ClipboardPreviewDialogProps {
  item: ClipboardDisplayCard | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPaste: (item: ClipboardDisplayCard) => void;
  onCopyOnly: (item: ClipboardDisplayCard) => void;
  onTogglePin: (item: ClipboardDisplayCard) => void;
  onOpenExternalLink: (href: string) => void;
  onPreviewFileRef: (resourceId: string, versionId?: string | null) => void;
}

export const ClipboardPreviewDialog: React.FC<ClipboardPreviewDialogProps> = ({
  item,
  open,
  onOpenChange,
  onPaste,
  onCopyOnly,
  onTogglePin,
  onOpenExternalLink,
  onPreviewFileRef,
}) => {
  if (!item) return null;
  const { classified } = item;

  return (
    <PreviewModal
      open={open}
      onOpenChange={onOpenChange}
      ariaLabel={`剪贴板快速预览 · ${CLIPBOARD_KIND_LABELS[classified.kind]}`}
      testId="clipboard-preview-modal"
      panelClassName="max-w-2xl"
      header={
        <div className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <ToneBadge tone="info">{CLIPBOARD_KIND_LABELS[classified.kind]}</ToneBadge>
            <span className="truncate text-section-title font-semibold text-foreground">
              {item.title ?? item.sourceLabel}
            </span>
            <span className="tabular shrink-0 text-supporting text-muted-foreground">
              · {formatCardMetaSummary(classified)}
            </span>
          </div>
          <CloseButton
            aria-label="关闭快速预览"
            onClick={() => onOpenChange(false)}
          />
        </div>
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => onTogglePin(item)}
            >
              {item.isPinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
              <span>{item.isPinned ? '取消固定' : '固定到看板'}</span>
            </Button>

            {classified.kind === 'link' && classified.linkMeta && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => onOpenExternalLink(classified.linkMeta!.href)}
              >
                <ExternalLink className="size-4" />
                <span>打开链接</span>
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => onCopyOnly(item)}
            >
              <Copy className="size-4" />
              <span>仅复制</span>
            </Button>
            <Button
              size="sm"
              onClick={() => onPaste(item)}
            >
              <ClipboardPaste className="size-4" />
              <span>粘贴至焦点</span>
            </Button>
          </div>
        </div>
      }
    >
      <ScrollArea className="max-h-[55vh] px-5 py-4">
        {classified.kind === 'color' && classified.colorValue ? (
          <div className="flex flex-col items-center gap-4 py-4">
            <div
              className="h-36 w-full max-w-md rounded-xl border border-border shadow-soft"
              style={{ backgroundColor: classified.colorValue }}
            />
            <code className="rounded-md bg-muted px-3 py-1.5 font-mono text-detail-title font-semibold text-foreground select-text">
              {classified.colorValue}
            </code>
          </div>
        ) : classified.kind === 'file-ref' && classified.files ? (
          <div className="flex flex-col gap-2">
            {classified.files.map((file) => (
              <div
                key={file.resourceId}
                className="flex items-center justify-between gap-3 rounded-lg border border-border/80 bg-card px-3.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <FolderOpen className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <div className="min-w-0 text-control font-medium text-foreground">
                    <MiddleTruncate text={file.name} />
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {file.sizeBytes !== undefined && (
                    <span className="tabular text-supporting text-muted-foreground">
                      {formatClipByteSize(file.sizeBytes)}
                    </span>
                  )}
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => onPreviewFileRef(file.resourceId, file.versionId)}
                  >
                    预览文件
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <pre
            className={
              classified.kind === 'code'
                ? 'rounded-lg bg-muted/65 p-4 font-mono text-supporting leading-relaxed whitespace-pre-wrap break-words text-foreground select-text'
                : 'font-sans text-body leading-relaxed whitespace-pre-wrap break-words text-foreground select-text'
            }
          >
            {item.contentText}
          </pre>
        )}
      </ScrollArea>
    </PreviewModal>
  );
};
