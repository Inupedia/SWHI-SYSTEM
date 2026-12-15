import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { FileNode, FileTag } from '@swhi/system-contracts';
import {
  AnimatedDisclosure,
  Button,
  IconButton,
  Input,
  ScrollArea,
  SelectControl,
  Skeleton,
  ToneBadge,
} from '@swhi/system-ui';
import { Download, Eye, Upload, X } from '@swhi/system-ui/icons';
import { fetchFileVersions, restoreFileVersion, updateFileTags, type FileVersion } from '../../api';
import { formatBytes } from '../../file-handlers';
import { FileGlyph } from '../browser/FileGlyph';

export const TAG_COLORS: Record<FileTag['color'], { label: string; swatch: string }> = {
  gray: { label: '灰色', swatch: 'var(--neutral)' },
  red: { label: '红色', swatch: 'var(--danger)' },
  orange: { label: '橙色', swatch: 'var(--domain-warning)' },
  yellow: { label: '黄色', swatch: 'var(--domain-watch)' },
  green: { label: '绿色', swatch: 'var(--success)' },
  blue: { label: '蓝色', swatch: 'var(--info)' },
  purple: { label: '紫色', swatch: 'var(--chart-3)' },
};

export function FileInspector({ node, location, onPreview, onVersionUpload, onVersionDownload, onChange, onClose, embedded = false }: {
  node: FileNode;
  location: string;
  onPreview: () => void;
  onVersionUpload: (file: File) => void;
  onVersionDownload: (version: number) => void;
  onChange: () => Promise<void>;
  onClose?: () => void;
  embedded?: boolean;
}) {
  const canVersion = node.capabilities.includes('version');
  const canTag = node.capabilities.includes('tag');
  const [versions, setVersions] = useState<FileVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [newTag, setNewTag] = useState('');
  const [color, setColor] = useState<FileTag['color']>('blue');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const versionPicker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!canVersion || !versionsOpen) return;
    const controller = new AbortController();
    setVersionsLoading(true);
    void fetchFileVersions(node.id, controller.signal)
      .then((rows) => { if (!controller.signal.aborted) setVersions(rows); })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setMessage(err instanceof Error ? err.message : '无法读取版本');
      })
      .finally(() => {
        if (!controller.signal.aborted) setVersionsLoading(false);
      });
    return () => controller.abort();
  }, [canVersion, node.id, node.version, versionsOpen]);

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
            <div className="truncate font-medium">{node.name}</div>
            <span className="text-caption text-muted-foreground">{node.kind === 'folder' ? '文件夹' : formatBytes(node.sizeBytes)}</span>
          </div>
        </div>
        {onClose && (
          <IconButton type="button" variant="ghost" size="xs" aria-label="关闭属性面板" onClick={onClose}>
            <X className="size-4" />
          </IconButton>
        )}
      </div>
      <dl className="mt-4 space-y-2">
        <div><dt className="text-caption text-muted-foreground">所在位置</dt><dd className="break-all">{location}{node.virtualPath}</dd></div>
        <div><dt className="text-caption text-muted-foreground">所有者</dt><dd>{node.ownerLogin}</dd></div>
        <div><dt className="text-caption text-muted-foreground">创建时间</dt><dd className="tabular">{new Date(node.createdAt).toLocaleString('zh-CN')}</dd></div>
        <div><dt className="text-caption text-muted-foreground">修改时间</dt><dd className="tabular">{new Date(node.updatedAt).toLocaleString('zh-CN')}</dd></div>
        {node.kind === 'file' && <div><dt className="text-caption text-muted-foreground">当前版本</dt><dd className="tabular">V{node.version}</dd></div>}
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

      {(canTag || node.tags.length > 0) && (
        <section className="mt-4 space-y-2 border-t border-border pt-3">
          <h2 className="font-medium">标签</h2>
          <ul className="flex flex-wrap gap-1">
            {node.tags.map((tag) => (
              <li key={tag.name} className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-caption">
                <span style={{ backgroundColor: TAG_COLORS[tag.color]?.swatch ?? 'var(--primary)' }} className="size-2 rounded-full" />{tag.name}
                {canTag && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`移除 ${tag.name}`}
                    disabled={busy}
                    className="size-4 p-0 text-muted-foreground hover:text-foreground"
                    onClick={() => void commit(() => updateFileTags(node.id, node.tags.filter((item) => item.name !== tag.name)))}
                  >
                    <X className="size-3" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {canTag && (
            <form onSubmit={addTag} className="space-y-2">
              <Input aria-label="新标签" placeholder="输入标签名称" maxLength={40} value={newTag} onChange={(event) => setNewTag(event.target.value)} />
              <div className="flex items-center gap-2">
                <SelectControl
                  label="标签颜色"
                  width="compact"
                  controlSize="sm"
                  className="min-w-0 flex-1"
                  value={color}
                  onChange={(value) => setColor(value as FileTag['color'])}
                  options={Object.entries(TAG_COLORS).map(([id, definition]) => ({ value: id, label: definition.label }))}
                />
                <Button type="submit" size="sm" disabled={busy || !newTag.trim()}>添加</Button>
              </div>
            </form>
          )}
        </section>
      )}

      {canVersion && (
        <section className="mt-4 space-y-2 border-t border-border pt-3">
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={versionsOpen}
              onClick={() => setVersionsOpen((open) => !open)}
            >
              历史版本
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => versionPicker.current?.click()}>
              <Upload className="size-3" />新版本
            </Button>
          </div>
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
          <AnimatedDisclosure open={versionsOpen}>
            {versionsLoading ? (
              <div role="status" aria-busy="true" aria-label="正在加载历史版本" className="space-y-2 py-1">
                <span className="sr-only">正在加载历史版本</span>
                <Skeleton className="h-3.5 w-32 rounded" />
                <Skeleton className="h-3 w-40 rounded" />
                <Skeleton className="h-3.5 w-28 rounded" />
              </div>
            ) : versions.length === 0 ? (
              <p className="text-caption text-muted-foreground">暂无历史版本记录</p>
            ) : (
              <ScrollArea className="max-h-52">
                <ul className="divide-y">
                  {versions.map((revision) => (
                    <li key={revision.version} className="space-y-1 py-2">
                      <div className="text-caption">V{revision.version} · {revision.authorLogin}</div>
                      <time className="text-caption tabular text-muted-foreground">{new Date(revision.createdAt).toLocaleString('zh-CN')}</time>
                      <div className="flex flex-wrap gap-1">
                        <Button type="button" variant="ghost" size="sm" onClick={() => onVersionDownload(revision.version)}>
                          <Download className="size-3" />下载
                        </Button>
                        {revision.version !== node.version && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => void commit(() => restoreFileVersion(node.id, revision.version))}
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
      {message && <p className="py-2 text-control text-danger" role="alert">{message}</p>}
      <AnimatedDisclosure
        summary="高级属性"
        className="mt-4 border-t border-border pt-3"
        summaryClassName="text-caption font-normal text-muted-foreground hover:text-foreground"
        contentClassName="pt-2"
      >
        <dl className="space-y-2 text-caption">
          <div><dt>Resource ID</dt><dd className="break-all font-mono">{node.resourceRef.resourceId}</dd></div>
          {node.sha256 && <div><dt>SHA-256</dt><dd className="break-all font-mono">{node.sha256}</dd></div>}
          {node.etag && <div><dt>ETag</dt><dd className="break-all font-mono">{node.etag}</dd></div>}
        </dl>
      </AnimatedDisclosure>
    </ScrollArea>
  );
}
