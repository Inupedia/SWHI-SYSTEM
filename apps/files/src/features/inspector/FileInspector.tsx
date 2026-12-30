import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { FileNode, FileTag } from '@swhi/system-contracts';
import {
  AnimatedDisclosure,
  Button,
  FeedbackModal,
  IconButton,
  Input,
  ScrollArea,
  SelectControl,
  ToneBadge,
} from '@swhi/system-ui';
import { Eye, FolderOpen, Lock, Shield, Tag, X } from '@swhi/system-ui/icons';
import {
  fetchFileVersions,
  updateFileTags,
  type FileVersion,
  type ResourceLink,
} from '../../api';
import { formatBytes } from '../../file-handlers';
import { FileGlyph } from '../browser/FileGlyph';
import { FilesUserAvatar } from '../auth/files-user-avatars';
import {
  formatAccessTierLabel,
  formatGrantSourceLabel,
  formatSensitivityLabel,
  formatUserDisplayName,
} from '../preview/permission-labels';
import { FileInspectorCollabSections } from './FileInspectorCollabSections';
import { FileInspectorLockSection } from './FileInspectorLockSection';
import { FileInspectorVersionsSection } from './FileInspectorVersionsSection';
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
  defaultVersionsOpen?: boolean;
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
  defaultVersionsOpen = false,
}: FileInspectorProps) {
  const canManageVersions = node.capabilities.includes('version');
  const canViewVersions =
    node.kind === 'file' &&
    node.status === 'active' &&
    Boolean(isManagedLocation ?? (canManageVersions || node.capabilities.includes('copy')));
  const canViewLinks = node.kind === 'file' && node.status === 'active';
  const canCheckout = node.kind === 'file' && node.status === 'active' && node.capabilities.includes('checkout');
  const canTag = node.capabilities.includes('tag');

  const [versions, setVersions] = useState<FileVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [versionsError, setVersionsError] = useState<string | null>(null);
  const [versionsOpen, setVersionsOpen] = useState(defaultVersionsOpen);
  const [permissionsOpen, setPermissionsOpen] = useState(false);
  const [activeLockToken, setActiveLockToken] = useState<string | null>(null);
  const [newTag, setNewTag] = useState('');
  const [color, setColor] = useState<FileTag['color']>('blue');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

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
      contentClassName={embedded ? 'px-6 py-4' : 'p-4'}
    >
      {!embedded && (
        <div className="mb-4 flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <FileGlyph kind={node.kind} extension={node.extension} className="size-7 shrink-0" />
            <div className="min-w-0">
              <div className="truncate font-medium" title={node.name}>{node.name}</div>
              <div className="mt-0.5 flex items-center gap-1.5">
                <span className="text-caption text-muted-foreground">
                  {node.kind === 'folder' ? '文件夹' : formatBytes(node.sizeBytes)}
                </span>
                <ToneBadge tone={node.capabilities.includes('rename') ? 'success' : 'warning'}>
                  {node.capabilities.includes('rename') ? '可编辑' : '只读'}
                </ToneBadge>
              </div>
            </div>
          </div>
          {onClose && (
            <IconButton type="button" variant="ghost" size="xs" aria-label="关闭属性面板" onClick={onClose}>
              <X className="size-4" />
            </IconButton>
          )}
        </div>
      )}

      {/* Structured 2-column metadata grid */}
      <dl className={embedded ? 'grid grid-cols-2 gap-x-6 gap-y-3 pb-4' : 'space-y-2 pb-3'}>
        <div data-bot-zone="">
          <dt className="text-caption text-muted-foreground">所有者</dt>
          <dd className="mt-1 flex items-center gap-2 font-medium text-foreground">
            <FilesUserAvatar
              login={node.ownerLogin}
              displayName={formatUserDisplayName(node.ownerDisplayName, node.ownerLogin)}
              size="sm"
              interactive="hover"
            />
            <span className="truncate">
              {formatUserDisplayName(node.ownerDisplayName, node.ownerLogin)}
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-caption text-muted-foreground">{node.kind === 'file' ? '大小与版本' : '类型'}</dt>
          <dd className="tabular mt-0.5 text-foreground">
            {node.kind === 'folder' ? '文件夹' : `${formatBytes(node.sizeBytes)} · V${node.version}`}
          </dd>
        </div>
        <div>
          <dt className="text-caption text-muted-foreground">创建时间</dt>
          <dd className="tabular mt-0.5 text-foreground/90">{new Date(node.createdAt).toLocaleString('zh-CN')}</dd>
        </div>
        <div>
          <dt className="text-caption text-muted-foreground">修改时间</dt>
          <dd className="tabular mt-0.5 text-foreground/90">{new Date(node.updatedAt).toLocaleString('zh-CN')}</dd>
        </div>
        <div className={embedded ? 'col-span-2' : undefined}>
          <dt className="text-caption text-muted-foreground">所在位置</dt>
          <dd className="mt-1 flex items-center gap-1.5 rounded-lg bg-surface-secondary/65 px-2.5 py-1.5 text-supporting text-foreground/90 break-all">
            <FolderOpen className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>
              {location}
              {node.virtualPath}
            </span>
          </dd>
        </div>
      </dl>

      {!embedded && node.capabilities.includes('preview') && (
        <Button type="button" variant="outline" size="sm" className="mb-3" onClick={onPreview}>
          <Eye className="size-4" />
          快速预览
        </Button>
      )}

      <FileInspectorLockSection
        node={node}
        canCheckout={canCheckout}
        busy={busy}
        activeLockToken={activeLockToken}
        onActiveLockTokenChange={setActiveLockToken}
        onCommit={commit}
      />

      {canViewVersions && (
        <FileInspectorVersionsSection
          node={node}
          canManageVersions={canManageVersions}
          versions={versions}
          versionsLoading={versionsLoading}
          versionsError={versionsError}
          versionsOpen={versionsOpen}
          busy={busy}
          onToggleOpen={() => setVersionsOpen((open) => !open)}
          onRetry={() => loadVersions(new AbortController().signal)}
          onVersionUpload={onVersionUpload}
          onVersionPreview={onVersionPreview}
          onVersionDownload={onVersionDownload}
          onCommit={commit}
        />
      )}

      {(canTag || node.tags.length > 0) && (
        <section className="border-t border-border/70 py-4">
          <div className="mb-2.5 flex items-center gap-1.5 text-control font-semibold text-foreground">
            <Tag className="size-4 text-muted-foreground" aria-hidden="true" />
            <span>标签</span>
          </div>
          {node.tags.length > 0 && (
            <ul className="mb-2.5 flex flex-wrap gap-1.5">
              {node.tags.map((tag) => (
                <li
                  key={tag.name}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-surface-secondary/60 px-2.5 py-0.5 text-caption font-medium text-foreground"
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
          )}
          {canTag && (
            <form onSubmit={addTag} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <Input
                size="sm"
                aria-label="新标签"
                placeholder="输入标签名称…"
                maxLength={40}
                value={newTag}
                onChange={(event) => setNewTag(event.target.value)}
                className="min-w-0 flex-1"
              />
              <SelectControl
                label="标签颜色"
                width="compact"
                controlSize="sm"
                className="w-24 shrink-0"
                value={color}
                onChange={(value) => setColor(value as FileTag['color'])}
                options={Object.entries(TAG_COLORS).map(([id, definition]) => ({
                  value: id,
                  label: definition.label,
                }))}
              />
              <Button type="submit" size="sm" variant="secondary" disabled={busy || !newTag.trim()}>
                添加
              </Button>
            </form>
          )}
        </section>
      )}

      {node.status === 'active' && (
        <section data-testid="inspector-permissions-section" className="border-t border-border/70 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-control font-semibold text-foreground">
              <Shield className="size-4 text-muted-foreground" aria-hidden="true" />
              <span>安全与访问权限</span>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {node.storageBucket && (
                <ToneBadge tone="info">桶：{node.storageBucket}</ToneBadge>
              )}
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
            className="mt-3 w-full justify-center"
            onClick={() => setPermissionsOpen(true)}
          >
            <Lock className="size-3.5" aria-hidden="true" />
            {node.capabilities.includes('manageAcl')
              ? '管理权限规则与安全策略…'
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
        className="border-t border-border/70 pt-3.5"
        summaryClassName="text-caption font-medium text-muted-foreground hover:text-foreground"
        contentClassName="pt-2.5"
      >
        <dl className="space-y-2 rounded-lg bg-surface-secondary/50 p-3 text-caption">
          <div className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground">Resource ID</dt>
            <dd className="break-all font-mono text-foreground/90">{node.resourceRef.resourceId}</dd>
          </div>
          {node.sha256 && (
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground">SHA-256</dt>
              <dd className="break-all font-mono text-foreground/90">{node.sha256}</dd>
            </div>
          )}
          {node.etag && (
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground">ETag</dt>
              <dd className="break-all font-mono text-foreground/90">{node.etag}</dd>
            </div>
          )}
        </dl>
      </AnimatedDisclosure>
    </ScrollArea>
  );
}
