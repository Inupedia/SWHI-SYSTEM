import { useRef } from 'react';
import type { FileNode } from '@swhi/system-contracts';
import { AnimatedDisclosure, Button, FeedbackModal, ScrollArea, Skeleton, ToneBadge, useConfirm } from '@swhi/system-ui';
import {
  ChevronDown,
  DownloadAnimatedIcon,
  Eye,
  History,
  Lock,
  RefreshCwAnimatedIcon,
  RotateCcw,
  Trash2,
  UploadAnimatedIcon,
} from '@swhi/system-ui/icons';
import { deleteFileVersion, restoreFileVersion, type FileVersion } from '../../api';
import { formatBytes } from '../../file-handlers';
import { formatUserDisplayName } from '../preview/permission-labels';
import { FilesUserAvatar } from '../auth/files-user-avatars';

export interface FileInspectorVersionsSectionProps {
  node: FileNode;
  canManageVersions: boolean;
  versions: FileVersion[];
  versionsLoading: boolean;
  versionsError: string | null;
  versionsOpen: boolean;
  busy: boolean;
  onToggleOpen: () => void;
  onRetry: () => void;
  onVersionUpload: (file: File) => void;
  onVersionPreview?: (version: FileVersion) => void;
  onVersionDownload: (version: FileVersion) => void;
  onCommit: (action: () => Promise<void>) => Promise<void>;
}

export function FileInspectorVersionsSection({
  node,
  canManageVersions,
  versions,
  versionsLoading,
  versionsError,
  versionsOpen,
  busy,
  onToggleOpen,
  onRetry,
  onVersionUpload,
  onVersionPreview,
  onVersionDownload,
  onCommit,
}: FileInspectorVersionsSectionProps) {
  const versionPicker = useRef<HTMLInputElement>(null);
  const confirm = useConfirm();
  const canDeleteVersions = canManageVersions && node.capabilities.includes('trash');

  return (
    <section data-testid="inspector-versions-section" className="border-t border-border/70 py-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          data-ui-surface="custom-trigger"
          data-testid="inspector-versions-toggle"
          aria-expanded={versionsOpen}
          onClick={onToggleOpen}
          className="inline-flex items-center gap-1.5 rounded-md py-1 text-control font-semibold text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <History className="size-4 text-muted-foreground" aria-hidden="true" />
          <span>历史版本</span>
          <span className="tabular rounded-full bg-secondary px-1.5 py-0.5 text-caption font-medium text-muted-foreground">
            V{node.version}
          </span>
          <ChevronDown
            className={`size-3.5 text-muted-foreground transition-transform duration-150 ${versionsOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
        {canManageVersions && (
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={busy}
            onClick={() => versionPicker.current?.click()}
          >
            <UploadAnimatedIcon className="size-3.5" aria-hidden="true" />
            上传新版本
          </Button>
        )}
      </div>

      {canManageVersions && (
        <input
          type="file"
          className="hidden"
          ref={versionPicker}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onVersionUpload(file);
            event.target.value = '';
          }}
        />
      )}

      <AnimatedDisclosure open={versionsOpen} className="mt-2.5">
        {versionsLoading ? (
          <div role="status" aria-busy="true" aria-label="正在加载历史版本" className="space-y-2 py-1">
            <span className="sr-only">正在加载历史版本</span>
            <Skeleton className="h-12 w-full rounded-lg" />
            <Skeleton className="h-12 w-full rounded-lg" />
          </div>
        ) : versionsError ? (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-border/75 bg-muted/35 px-3 py-2.5 text-caption text-muted-foreground">
            <span>历史版本暂不可用</span>
            <Button type="button" variant="outline" size="xs" onClick={onRetry}>
              <RefreshCwAnimatedIcon className="size-3" />
              重试
            </Button>
            <FeedbackModal
              open
              tone="error"
              title="无法加载历史版本"
              message={versionsError}
              onRetry={onRetry}
            />
          </div>
        ) : versions.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border/80 px-3 py-3 text-center text-caption text-muted-foreground">
            暂无历史版本记录
          </p>
        ) : (
          <ScrollArea className="max-h-60">
            <ul className="space-y-1.5 pr-1">
              {versions.map((revision) => {
                const isCurrent = revision.version === node.version;
                return (
                  <li
                    key={revision.versionId}
                    data-testid={`inspector-version-${revision.version}`}
                    className="rounded-lg border border-border/70 bg-surface-secondary/45 px-3 py-2.5 transition-colors hover:bg-surface-secondary/75"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-caption">
                        <span className="tabular rounded bg-primary/12 px-1.5 py-0.5 font-semibold text-primary">
                          V{revision.version}
                        </span>
                        {isCurrent && <ToneBadge tone="success">当前</ToneBadge>}
                        <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                          <FilesUserAvatar
                            login={revision.authorLogin}
                            displayName={formatUserDisplayName(revision.authorDisplayName, revision.authorLogin)}
                            size="2xs"
                          />
                          <span>
                            {formatUserDisplayName(revision.authorDisplayName, revision.authorLogin)}
                          </span>
                        </span>
                        {revision.retentionState === 'pinned_submission' && (
                          <ToneBadge tone="brand" data-testid={`version-pinned-badge-${revision.version}`}>
                            <span className="inline-flex items-center gap-0.5">
                              <Lock className="size-2.5" aria-hidden="true" />
                              提资锁定
                            </span>
                          </ToneBadge>
                        )}
                        {revision.retentionState === 'pending_submission' && (
                          <ToneBadge tone="warning" data-testid={`version-pending-badge-${revision.version}`}>
                            待提资确认
                          </ToneBadge>
                        )}
                        {revision.retentionState === 'archived' && <ToneBadge tone="neutral">已归档</ToneBadge>}
                      </div>

                      <div className="flex items-center gap-1">
                        {onVersionPreview && node.capabilities.includes('preview') && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            data-testid={`version-preview-${revision.version}`}
                            onClick={() => onVersionPreview(revision)}
                          >
                            <Eye className="size-3" />
                            预览
                          </Button>
                        )}
                        {node.capabilities.includes('download') && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            data-testid={`version-download-${revision.version}`}
                            onClick={() => onVersionDownload(revision)}
                          >
                            <DownloadAnimatedIcon className="size-3" />
                            下载
                          </Button>
                        )}
                        {canManageVersions && !isCurrent && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            disabled={busy}
                            onClick={() => void onCommit(() => restoreFileVersion(node.id, revision.version))}
                          >
                            <RotateCcw className="size-3" />
                            恢复
                          </Button>
                        )}
                        {canDeleteVersions && !isCurrent && revision.retentionState === 'standard' && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            disabled={busy}
                            data-testid={`version-delete-${revision.version}`}
                            className="text-danger hover:bg-danger-soft hover:text-danger"
                            onClick={() => {
                              void confirm({
                                title: `删除历史版本 V${revision.version}？`,
                                description:
                                  '仅移除该历史版本的记录指针，不影响当前版本及已被共享或业务单据锁定的版本。若无其他引用，底层文件块将由系统后台延后自动回收。',
                                confirmLabel: '删除版本',
                                tone: 'danger',
                              }).then((ok) => {
                                if (!ok) return;
                                void onCommit(async () => {
                                  await deleteFileVersion(node.id, revision.version);
                                  onRetry();
                                });
                              });
                            }}
                          >
                            <Trash2 className="size-3" />
                            删除
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-caption text-muted-foreground tabular">
                      <time>{new Date(revision.createdAt).toLocaleString('zh-CN')}</time>
                      <span>· {formatBytes(revision.sizeBytes)}</span>
                      {revision.sha256 && (
                        <span
                          className="truncate font-mono opacity-80"
                          title={revision.sha256}
                          data-testid={`version-sha256-${revision.version}`}
                        >
                          · SHA-256: {revision.sha256.slice(0, 12)}…
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </ScrollArea>
        )}
      </AnimatedDisclosure>
    </section>
  );
}
