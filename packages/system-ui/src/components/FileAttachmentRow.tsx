import type {
  FileAttachmentController,
  FileAttachmentItem,
  FileVersionSummary,
  FilesPickPurpose,
} from '@swhi/system-contracts';
import { Download, Eye, FolderInput, FolderSearch, History, X } from 'lucide-react';
import { Button } from '../ui/button';
import { ToneBadge } from '../ui/tone-badge';

export function formatAttachmentBytes(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export interface FileAttachmentRowProps {
  item: FileAttachmentItem;
  editable: boolean;
  readOnly: boolean;
  hasOnChange: boolean;
  purpose: FilesPickPurpose;
  controller?: FileAttachmentController;
  versionList?: readonly FileVersionSummary[];
  versionsOpen: boolean;
  importing: boolean;
  onToggleVersions: (item: FileAttachmentItem) => void;
  onSelectRevision: (item: FileAttachmentItem, version: FileVersionSummary | 'latest') => void;
  onImportLegacyOss: (item: FileAttachmentItem) => void;
  onDetach: (item: FileAttachmentItem) => void;
}

export function FileAttachmentRow({
  item,
  editable,
  readOnly,
  hasOnChange,
  purpose,
  controller,
  versionList,
  versionsOpen,
  importing,
  onToggleVersions,
  onSelectRevision,
  onImportLegacyOss,
  onDetach,
}: FileAttachmentRowProps) {
  const sizeText = formatAttachmentBytes(item.sizeBytes);
  const canQuickLook = Boolean(
    item.ref && controller?.canPreviewInQuickLook && controller.previewItem
  );
  const canReveal = Boolean(
    item.ref &&
      !item.accessibleViaRetention &&
      controller?.canRevealInFiles &&
      controller.revealItem
  );
  const canSwitchVersion = Boolean(
    editable && item.ref && purpose !== 'submission' && controller?.listVersions
  );

  return (
    <li className="rounded-lg border border-border bg-surface-secondary px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {canQuickLook ? (
              <button
                type="button"
                className="truncate text-left text-control font-medium text-foreground underline-offset-4 hover:text-primary hover:underline"
                onClick={() => void controller?.previewItem?.(item)}
              >
                {item.name}
              </button>
            ) : (
              <p className="truncate text-control font-medium text-foreground">{item.name}</p>
            )}
            {typeof item.version === 'number' && (
              <ToneBadge tone="neutral">V{item.version}</ToneBadge>
            )}
            {item.ref?.revision.mode === 'pinned' ? (
              <ToneBadge
                tone={
                  item.retentionState === 'pinned_submission' ||
                  item.retentionState === 'archived'
                    ? 'success'
                    : 'warning'
                }
              >
                {item.retentionState === 'pinned_submission' ||
                item.retentionState === 'archived'
                  ? '锁定版本'
                  : '固定版本'}
              </ToneBadge>
            ) : item.ref ? (
              <ToneBadge tone="info">跟随最新</ToneBadge>
            ) : (
              <ToneBadge tone="neutral">历史 OSS</ToneBadge>
            )}
            {item.ossId && item.ref && (
              <ToneBadge tone={item.syncStatus === 'failed' ? 'danger' : 'neutral'}>
                {item.syncStatus === 'synced'
                  ? '企业 OSS 已同步'
                  : item.syncStatus === 'local_only'
                    ? '本地映射'
                    : 'OSS 待同步'}
              </ToneBadge>
            )}
          </div>
          <p className="mt-0.5 truncate text-caption text-muted-foreground tabular">
            {item.ref ? `资源 ${item.ref.resourceId.slice(0, 8)}` : `ossId: ${item.ossId ?? '—'}`}
            {item.ossId && item.ref ? ` · ossId: ${item.ossId}` : ''}
            {sizeText ? ` · ${sizeText}` : ''}
            {item.createdByName ? ` · ${item.createdByName}` : ''}
            {item.unavailableReason ? ` · 不可用 (${item.unavailableReason})` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {canQuickLook && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`预览 ${item.name}`}
              onClick={() => void controller?.previewItem?.(item)}
            >
              <Eye size={13} aria-hidden="true" />
              预览
            </Button>
          )}
          {canReveal && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`在 Files 中定位 ${item.name}`}
              onClick={() => void controller?.revealItem?.(item)}
            >
              <FolderSearch size={13} aria-hidden="true" />
              定位
            </Button>
          )}
          {canSwitchVersion && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`切换 ${item.name} 版本`}
              onClick={() => onToggleVersions(item)}
            >
              <History size={13} aria-hidden="true" />
              版本
            </Button>
          )}
          {!item.ref && item.ossId && controller?.importLegacyOssItem && !readOnly && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={importing}
              onClick={() => onImportLegacyOss(item)}
            >
              <FolderInput size={13} aria-hidden="true" />
              {importing ? '归档中…' : '归入 Files'}
            </Button>
          )}
          {controller?.downloadItem ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void controller.downloadItem?.(item)}
            >
              <Download size={13} aria-hidden="true" />
              下载
            </Button>
          ) : item.downloadUrl ? (
            <Button asChild variant="outline" size="sm">
              <a
                href={item.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                download={item.name}
              >
                <Download size={13} aria-hidden="true" />
                下载
              </a>
            </Button>
          ) : null}
          {!readOnly && hasOnChange && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`移除附件 ${item.name}`}
              onClick={() => onDetach(item)}
            >
              <X size={13} aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      {versionsOpen && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-border pt-2">
          <span className="text-caption text-muted-foreground">版本引用模式：</span>
          <Button
            type="button"
            size="sm"
            variant={item.ref?.revision.mode === 'latest' ? 'secondary' : 'outline'}
            onClick={() => onSelectRevision(item, 'latest')}
          >
            跟随最新版本
          </Button>
          {(versionList ?? []).map((ver) => (
            <Button
              key={ver.versionId}
              type="button"
              size="sm"
              variant={
                item.ref?.revision.mode === 'pinned' &&
                item.ref.revision.versionId === ver.versionId
                  ? 'secondary'
                  : 'outline'
              }
              onClick={() => onSelectRevision(item, ver)}
            >
              固定 V{ver.version}
            </Button>
          ))}
        </div>
      )}
    </li>
  );
}
