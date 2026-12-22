import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { FileNode, FileTag } from '@swhi/system-contracts';
import {
  AnimatedDisclosure,
  Button,
  FeedbackModal,
  IconButton,
  Input,
  ScrollArea,
  SelectControl,
  Skeleton,
  ToneBadge,
} from '@swhi/system-ui';
import { Download, Eye, Lock, LockOpen, RefreshCw, Upload, X } from '@swhi/system-ui/icons';
import {
  checkinFile,
  checkoutFile,
  fetchFileVersions,
  releaseFileLock,
  restoreFileVersion,
  updateFileTags,
  type FileVersion,
  type ResourceLink,
} from '../../api';
import { formatBytes } from '../../file-handlers';
import { FileGlyph } from '../browser/FileGlyph';
import {
  formatAccessTierLabel,
  formatGrantSourceLabel,
  formatSensitivityLabel,
} from '../preview/permission-labels';
import { FileInspectorCollabSections } from './FileInspectorCollabSections';
import { NodePermissionsDialog } from './NodePermissionsDialog';

export const TAG_COLORS: Record<FileTag['color'], { label: string; swatch: string }> = {
  gray: { label: '灰色', swatch: 'var(--neutral)' },
  red: { label: '红色', swatch: 'var(--danger)' },
  orange: { label: '橙色', swatch: 'var(--domain-warning)' },
  yellow: { label: '黄色', swatch: 'var(--domain-watch)' },
  green: { label: '绿色', swatch: 'var(--success)' },
  blue: { label: '蓝色', swatch: 'var(--info)' },
  purple: { label: '紫色', swatch: 'var(--chart-3)' },
};

export interface FileInspectorProps {
  node: FileNode;
  location: string;
  /** Whether the node belongs to a managed space (enables read-only version history viewing). */
  isManagedLocation?: boolean;
  onPreview: () => void;
  onVersionUpload: (file: File) => void;
  onVersionPreview?: (version: FileVersion) => void;
  onVersionDownload: (version: FileVersion) => void;
  onOpenBusinessLink?: (link: ResourceLink) => void;
  onChange: () => Promise<void>;
  onClose?: () => void;
  embedded?: boolean;
}

export function FileInspector({
  node,
  location,
  isManagedLocation,
  onPreview,
  onVersionUpload,
  onVersionPreview,
  onVersionDownload,
  onOpenBusinessLink,
  onChange,
  onClose,
  embedded = false,
}: FileInspectorProps) {
  const canManageVersions = node.capabilities.includes('version');
  const canViewVersions =
    node.kind === 'file' &&
    node.status === 'active' &&
    Boolean(isManagedLocation ?? (canManageVersions || node.capabilities.includes('copy')));
  const canViewLinks = node.kind === 'file' && node.status === 'active';
  const canCheckout =
    node.kind === 'file' &&
    node.status === 'active' &&
    node.capabilities.includes('checkout');
  const canTag = node.capabilities.includes('tag');

  const [versions, setVersions] = useState<FileVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [versionsError, setVersionsError] = useState<string | null>(null);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [permissionsOpen, setPermissionsOpen] = useState(false);

  const [activeLockToken, setActiveLockToken] = useState<string | null>(null);

  const [newTag, setNewTag] = useState('');
  const [color, setColor] = useState<FileTag['color']>('blue');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const versionPicker = useRef<HTMLInputElement>(null);

  const loadVersions = useCallback(
    (signal: AbortSignal) => {
      setVersionsLoading(true);
      setVersionsError(null);
      void fetchFileVersions(node.id, signal)
        .then((rows) => {
          if (!signal.aborted) setVersions(rows);
        })
        .catch((err: unknown) => {
          if (!signal.aborted) {
            setVersionsError(err instanceof Error ? err.message : '无法读取历史版本');
          }
        })
        .finally(() => {
          if (!signal.aborted) setVersionsLoading(false);
        });
    },
    [node.id]
  );

  useEffect(() => {
    setVersions([]);
    setVersionsError(null);
    setActiveLockToken(null);
    setMessage('');
  }, [node.id]);

  useEffect(() => {
    if (!canViewVersions || !versionsOpen) return;
    const controller = new AbortController();
    loadVersions(controller.signal);
    return () => controller.abort();
  }, [canViewVersions, loadVersions, node.version, versionsOpen]);

  const commit = async (action: () => Promise<void>) => {
    setMessage('');
    setBusy(true);
    try {
      await action();
      await onChange();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '无法更新文件属性');
    } finally {
      setBusy(false);
    }
  };

  const addTag = (event: FormEvent) => {
    event.preventDefault();
    const name = newTag.trim();
    if (!name) return;
    void commit(async () => {
      const tags = node.tags.filter((tag) => tag.name.toLowerCase() !== name.toLowerCase());
      await updateFileTags(node.id, [...tags, { name, color }]);
      setNewTag('');
    });
  };

  return (
    <ScrollArea
      as={embedded ? 'div' : 'aside'}
      aria-label={embedded ? undefined : '文件属性'}
      className={
        embedded
          ? 'min-h-0 flex-1 text-control'
          : 'max-h-80 w-full shrink-0 border-t border-border bg-card text-control lg:max-h-none lg:w-72 lg:border-s lg:border-t-0'
      }
      contentClassName="p-4"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <FileGlyph kind={node.kind} extension={node.extension} className="size-7 shrink-0" />
          <div className="min-w-0">
            <div className="truncate font-medium" title={node.name}>{node.name}</div>
            <span className="text-caption text-muted-foreground">
              {node.kind === 'folder' ? '文件夹' : formatBytes(node.sizeBytes)}
            </span>
          </div>
        </div>
        {onClose && (
          <IconButton type="button" variant="ghost" size="xs" aria-label="关闭属性面板" onClick={onClose}>
            <X className="size-4" />
          </IconButton>
        )}
      </div>
      <dl className="mt-4 space-y-2">
        <div>
          <dt className="text-caption text-muted-foreground">所在位置</dt>
          <dd className="break-all">
            {location}
            {node.virtualPath}
          </dd>
        </div>
        <div>
          <dt className="text-caption text-muted-foreground">所有者</dt>
          <dd>{node.ownerLogin}</dd>
        </div>
        <div>
          <dt className="text-caption text-muted-foreground">创建时间</dt>
          <dd className="tabular">{new Date(node.createdAt).toLocaleString('zh-CN')}</dd>
        </div>
        <div>
          <dt className="text-caption text-muted-foreground">修改时间</dt>
          <dd className="tabular">{new Date(node.updatedAt).toLocaleString('zh-CN')}</dd>
        </div>
        {node.kind === 'file' && (
          <div>
            <dt className="text-caption text-muted-foreground">当前版本</dt>
            <dd className="tabular">V{node.version}</dd>
          </div>
        )}
        <div>
          <dt className="text-caption text-muted-foreground">访问权限</dt>
          <dd>
            <ToneBadge tone={node.capabilities.includes('rename') ? 'success' : 'warning'}>
              {node.capabilities.includes('rename') ? '可编辑' : '只读'}
            </ToneBadge>
          </dd>
        </div>
      </dl>

      {node.capabilities.includes('preview') && (
        <Button type="button" variant="outline" size="sm" className="mt-3" onClick={onPreview}>
          <Eye className="size-4" />
          快速预览
        </Button>
      )}

      {(node.editLock || canCheckout) && (
        <section
          data-testid="inspector-edit-lock-section"
          className="mt-4 space-y-2 border-t border-border pt-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-medium">协同编辑锁</h2>
            {node.editLock ? (
              <ToneBadge tone={node.editLock.ownedByMe ? 'brand' : 'warning'} data-testid="inspector-lock-badge">
                <span className="inline-flex items-center gap-1">
                  <Lock className="size-2.5" aria-hidden="true" />
                  {node.editLock.ownedByMe ? '已由我签出' : `${node.editLock.holderDisplayName} 编辑中`}
                </span>
              </ToneBadge>
            ) : (
              <ToneBadge tone="neutral">未锁定</ToneBadge>
            )}
          </div>
          {node.editLock && (
            <p className="text-caption text-muted-foreground">
              客户端：{node.editLock.clientApp} · 租期至{' '}
              {new Date(node.editLock.expiresAt).toLocaleTimeString('zh-CN')}
            </p>
          )}
          {canCheckout && (
            <div className="flex flex-wrap gap-1.5">
              {!node.editLock ? (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  data-testid="inspector-lock-checkout"
                  disabled={busy}
                  onClick={() =>
                    void commit(async () => {
                      const res = await checkoutFile(
                        node.id,
                        { clientApp: 'files.workspace' },
                        { ifMatch: node.etag ?? undefined }
                      );
                      setActiveLockToken(res.lockToken);
                    })
                  }
                >
                  <Lock className="size-3" aria-hidden="true" />
                  签出编辑
                </Button>
              ) : node.editLock.ownedByMe ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    data-testid="inspector-lock-checkin"
                    disabled={busy}
                    onClick={() =>
                      void commit(async () => {
                        if (activeLockToken) {
                          await checkinFile(node.id, { lockToken: activeLockToken }, { lockToken: activeLockToken });
                        } else {
                          await releaseFileLock(node.id, {});
                        }
                        setActiveLockToken(null);
                      })
                    }
                  >
                    <LockOpen className="size-3" aria-hidden="true" />
                    签入并解锁
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    data-testid="inspector-lock-release"
                    disabled={busy}
                    onClick={() =>
                      void commit(async () => {
                        await releaseFileLock(
                          node.id,
                          activeLockToken ? { lockToken: activeLockToken } : {},
                          activeLockToken ? { lockToken: activeLockToken } : undefined
                        );
                        setActiveLockToken(null);
                      })
                    }
                  >
                    释放锁
                  </Button>
                </>
              ) : node.capabilities.includes('manageAcl') ? (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  data-testid="inspector-lock-force-release"
                  disabled={busy}
                  onClick={() =>
                    void commit(async () => {
                      await releaseFileLock(node.id, { force: true });
                    })
                  }
                >
                  <LockOpen className="size-3" aria-hidden="true" />
                  管理员强制解锁
                </Button>
              ) : null}
            </div>
          )}
        </section>
      )}

      {(canTag || node.tags.length > 0) && (
        <section className="mt-4 space-y-2 border-t border-border pt-3">
          <h2 className="font-medium">标签</h2>
          <ul className="flex flex-wrap gap-1">
            {node.tags.map((tag) => (
              <li
                key={tag.name}
                className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-caption"
              >
                <span
                  style={{ backgroundColor: TAG_COLORS[tag.color]?.swatch ?? 'var(--primary)' }}
                  className="size-2 rounded-full"
                />
                {tag.name}
                {canTag && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`移除 ${tag.name}`}
                    disabled={busy}
                    className="size-4 p-0 text-muted-foreground hover:text-foreground"
                    onClick={() =>
                      void commit(() =>
                        updateFileTags(
                          node.id,
                          node.tags.filter((item) => item.name !== tag.name)
                        )
                      )
                    }
                  >
                    <X className="size-3" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {canTag && (
            <form onSubmit={addTag} className="space-y-2">
              <Input
                aria-label="新标签"
                placeholder="输入标签名称"
                maxLength={40}
                value={newTag}
                onChange={(event) => setNewTag(event.target.value)}
              />
              <div className="flex items-center gap-2">
                <SelectControl
                  label="标签颜色"
                  width="compact"
                  controlSize="sm"
                  className="min-w-0 flex-1"
                  value={color}
                  onChange={(value) => setColor(value as FileTag['color'])}
                  options={Object.entries(TAG_COLORS).map(([id, definition]) => ({
                    value: id,
                    label: definition.label,
                  }))}
                />
                <Button type="submit" size="sm" disabled={busy || !newTag.trim()}>
                  添加
                </Button>
              </div>
            </form>
          )}
        </section>
      )}

      {canViewVersions && (
        <section
          data-testid="inspector-versions-section"
          className="mt-4 space-y-2 border-t border-border pt-3"
        >
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="inspector-versions-toggle"
              aria-expanded={versionsOpen}
              onClick={() => setVersionsOpen((open) => !open)}
            >
              历史版本
            </Button>
            {canManageVersions && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => versionPicker.current?.click()}
              >
                <Upload className="size-3" />
                新版本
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
          <AnimatedDisclosure open={versionsOpen}>
            {versionsLoading ? (
              <div
                role="status"
                aria-busy="true"
                aria-label="正在加载历史版本"
                className="space-y-2 py-1"
              >
                <span className="sr-only">正在加载历史版本</span>
                <Skeleton className="h-3.5 w-32 rounded" />
                <Skeleton className="h-3 w-40 rounded" />
                <Skeleton className="h-3.5 w-28 rounded" />
              </div>
            ) : versionsError ? (
              <div className="flex items-center justify-between gap-2 py-1 text-caption text-muted-foreground">
                <span>历史版本暂不可用</span>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => loadVersions(new AbortController().signal)}
                >
                  <RefreshCw className="size-3" />
                  重试
                </Button>
                <FeedbackModal
                  open
                  tone="error"
                  title="无法加载历史版本"
                  message={versionsError}
                  onRetry={() => loadVersions(new AbortController().signal)}
                />
              </div>
            ) : versions.length === 0 ? (
              <p className="text-caption text-muted-foreground">暂无历史版本记录</p>
            ) : (
              <ScrollArea className="max-h-60">
                <ul className="divide-y">
                  {versions.map((revision) => (
                    <li
                      key={revision.versionId}
                      data-testid={`inspector-version-${revision.version}`}
                      className="space-y-1 py-2"
                    >
                      <div className="flex flex-wrap items-center gap-1.5 text-caption">
                        <span className="tabular font-medium">V{revision.version}</span>
                        <span className="text-muted-foreground">· {revision.authorLogin}</span>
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
                        {revision.retentionState === 'archived' && (
                          <ToneBadge tone="neutral">已归档</ToneBadge>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-caption text-muted-foreground tabular">
                        <time>{new Date(revision.createdAt).toLocaleString('zh-CN')}</time>
                        <span>· {formatBytes(revision.sizeBytes)}</span>
                      </div>
                      {revision.sha256 && (
                        <div
                          className="truncate font-mono text-caption text-muted-foreground"
                          title={revision.sha256}
                          data-testid={`version-sha256-${revision.version}`}
                        >
                          SHA-256: {revision.sha256.slice(0, 12)}…
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1 pt-0.5">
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
                            <Download className="size-3" />
                            下载
                          </Button>
                        )}
                        {canManageVersions && revision.version !== node.version && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            disabled={busy}
                            onClick={() =>
                              void commit(() => restoreFileVersion(node.id, revision.version))
                            }
                          >
                            恢复为新版本
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </ScrollArea>
            )}
          </AnimatedDisclosure>
        </section>
      )}

      {node.status === 'active' && (
        <section
          data-testid="inspector-permissions-section"
          className="mt-4 space-y-2 border-t border-border pt-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-caption font-medium text-muted-foreground">安全与访问权限</span>
            <div className="flex flex-wrap items-center gap-1">
              <ToneBadge tone={node.sensitivityLevel === 'controlled' ? 'warning' : 'neutral'}>
                {formatSensitivityLabel(node.sensitivityLevel)}
              </ToneBadge>
              {node.noExternalShare && <ToneBadge tone="danger">禁外发</ToneBadge>}
              {(node.watermark || (node.accessTier && node.accessTier !== 'full')) && (
                <ToneBadge tone="warning">{formatAccessTierLabel(node.accessTier)}</ToneBadge>
              )}
              {node.grantSourceType && (
                <ToneBadge tone="brand">{formatGrantSourceLabel(node.grantSourceType)}</ToneBadge>
              )}
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full justify-center"
            onClick={() => setPermissionsOpen(true)}
          >
            <Lock className="size-3.5" />
            {node.capabilities.includes('manageAcl')
              ? '权限规则、安全策略与诊断…'
              : '查看权限来源诊断…'}
          </Button>
          {permissionsOpen && (
            <NodePermissionsDialog
              node={node}
              onClose={() => setPermissionsOpen(false)}
              onChange={onChange}
            />
          )}
        </section>
      )}

      <FileInspectorCollabSections
        nodeId={node.id}
        nodeVersion={node.version}
        canViewLinks={canViewLinks}
        canViewVersions={canViewVersions}
        onOpenBusinessLink={onOpenBusinessLink}
      />

      <FeedbackModal
        open={Boolean(message)}
        tone="error"
        title="属性操作失败"
        message={message}
        onDismiss={() => setMessage('')}
      />
      <AnimatedDisclosure
        summary="高级属性"
        className="mt-4 border-t border-border pt-3"
        summaryClassName="text-caption font-normal text-muted-foreground hover:text-foreground"
        contentClassName="pt-2"
      >
        <dl className="space-y-2 text-caption">
          <div>
            <dt>Resource ID</dt>
            <dd className="break-all font-mono">{node.resourceRef.resourceId}</dd>
          </div>
          {node.sha256 && (
            <div>
              <dt>SHA-256</dt>
              <dd className="break-all font-mono">{node.sha256}</dd>
            </div>
          )}
          {node.etag && (
            <div>
              <dt>ETag</dt>
              <dd className="break-all font-mono">{node.etag}</dd>
            </div>
          )}
        </dl>
      </AnimatedDisclosure>
    </ScrollArea>
  );
}
