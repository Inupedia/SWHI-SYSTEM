import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { FileNode, FileTag } from '@swhi/system-contracts';
import { Button, Input } from '@swhi/system-ui';
import { Download, Eye, Upload } from '@swhi/system-ui/icons';
import { fetchFileVersions, restoreFileVersion, updateFileTags, type FileVersion } from '../../api';
import { formatBytes } from '../../file-handlers';
import { FileGlyph } from '../browser/FileGlyph';

const colors: Record<FileTag['color'], { label: string; swatch: string }> = {
  gray: { label: '灰色', swatch: '#78716c' },
  red: { label: '红色', swatch: '#dc2626' },
  orange: { label: '橙色', swatch: '#ea580c' },
  yellow: { label: '黄色', swatch: '#ca8a04' },
  green: { label: '绿色', swatch: '#16a34a' },
  blue: { label: '蓝色', swatch: '#2563eb' },
  purple: { label: '紫色', swatch: '#9333ea' },
};

export function FileInspector({ node, location, onPreview, onVersionUpload, onVersionDownload, onChange }: {
  node: FileNode;
  location: string;
  onPreview: () => void;
  onVersionUpload: (file: File) => void;
  onVersionDownload: (version: number) => void;
  onChange: () => Promise<void>;
}) {
  const canVersion = node.capabilities.includes('version');
  const canTag = node.capabilities.includes('tag');
  const [versions, setVersions] = useState<FileVersion[]>([]);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [newTag, setNewTag] = useState('');
  const [color, setColor] = useState<FileTag['color']>('blue');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const versionPicker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!canVersion || !versionsOpen) return;
    const controller = new AbortController();
    void fetchFileVersions(node.id, controller.signal)
      .then((rows) => { if (!controller.signal.aborted) setVersions(rows); })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setMessage(err instanceof Error ? err.message : '无法读取版本');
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
    <aside aria-label="文件属性" className="hidden w-72 shrink-0 overflow-y-auto border-s border-border bg-surface-secondary/35 p-4 text-sm lg:block">
      <div className="flex items-center gap-2">
        <FileGlyph kind={node.kind} extension={node.extension} className="size-7 shrink-0" />
        <div className="min-w-0">
          <div className="truncate font-medium">{node.name}</div>
          <span className="text-xs text-muted-foreground">{node.kind === 'folder' ? '文件夹' : formatBytes(node.sizeBytes)}</span>
        </div>
      </div>
      <dl className="mt-4 space-y-2">
        <div><dt className="text-xs text-muted-foreground">所在位置</dt><dd className="break-all">{location}{node.virtualPath}</dd></div>
        <div><dt className="text-xs text-muted-foreground">所有者</dt><dd>{node.ownerLogin}</dd></div>
        <div><dt className="text-xs text-muted-foreground">创建时间</dt><dd>{new Date(node.createdAt).toLocaleString('zh-CN')}</dd></div>
        <div><dt className="text-xs text-muted-foreground">修改时间</dt><dd>{new Date(node.updatedAt).toLocaleString('zh-CN')}</dd></div>
        {node.kind === 'file' && <div><dt className="text-xs text-muted-foreground">当前版本</dt><dd>V{node.version}</dd></div>}
        <div><dt className="text-xs text-muted-foreground">访问权限</dt><dd>{node.capabilities.includes('rename') ? '可编辑' : '只读'}</dd></div>
      </dl>

      {node.capabilities.includes('preview') && <Button type="button" variant="outline" size="sm" className="mt-3"
        onClick={onPreview}><Eye className="size-4" />快速预览</Button>}

      {(canTag || node.tags.length > 0) && (
        <section className="mt-4 space-y-2 border-t border-border pt-3">
          <h2 className="font-medium">标签</h2>
          <ul className="flex flex-wrap gap-1">
            {node.tags.map((tag) => (
              <li key={tag.name} className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs">
                <span style={{ backgroundColor: colors[tag.color].swatch }} className="size-2 rounded-full" />{tag.name}
                {canTag && <button type="button" aria-label={`移除 ${tag.name}`} disabled={busy}
                  onClick={() => void commit(() => updateFileTags(node.id, node.tags.filter((item) => item.name !== tag.name)))}>×</button>}
              </li>
            ))}
          </ul>
          {canTag && <form onSubmit={addTag} className="flex flex-wrap gap-1">
            <Input aria-label="新标签" maxLength={40} value={newTag} className="min-w-20 flex-1" onChange={(event) => setNewTag(event.target.value)} />
            <select aria-label="标签颜色" value={color} className="rounded-md border border-input bg-background"
              onChange={(event) => setColor(event.target.value as FileTag['color'])}>
              {Object.entries(colors).map(([id, definition]) => <option key={id} value={id}>{definition.label}</option>)}
            </select>
            <Button type="submit" size="sm" disabled={busy || !newTag.trim()}>添加</Button>
          </form>}
        </section>
      )}

      {canVersion && (
        <section className="mt-4 space-y-2 border-t border-border pt-3">
          <div className="flex items-center justify-between gap-2">
            <Button type="button" variant="ghost" size="sm" aria-expanded={versionsOpen}
              onClick={() => setVersionsOpen((open) => !open)}>历史版本</Button>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => versionPicker.current?.click()}>
              <Upload className="size-3" />新版本
            </Button>
          </div>
          <input type="file" className="hidden" ref={versionPicker} onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onVersionUpload(file);
            event.target.value = '';
          }} />
          {versionsOpen && <ul className="max-h-52 divide-y overflow-y-auto">
            {versions.map((revision) => (
              <li key={revision.version} className="space-y-1 py-2">
                <div className="text-xs">V{revision.version} · {revision.authorLogin}</div>
                <time className="text-xs text-muted-foreground">{new Date(revision.createdAt).toLocaleString('zh-CN')}</time>
                <div className="flex flex-wrap gap-1">
                  <Button type="button" variant="ghost" size="sm" onClick={() => onVersionDownload(revision.version)}>
                    <Download className="size-3" />下载
                  </Button>
                  {revision.version !== node.version && <Button type="button" variant="ghost" size="sm" disabled={busy}
                    onClick={() => void commit(() => restoreFileVersion(node.id, revision.version))}>恢复为新版本</Button>}
                </div>
              </li>
            ))}
          </ul>}
        </section>
      )}
      {message && <p className="py-2 text-sm text-danger" role="alert">{message}</p>}
      <details className="mt-4 border-t border-border pt-3">
        <summary className="cursor-pointer text-xs text-muted-foreground">高级属性</summary>
        <dl className="mt-2 space-y-2 text-xs">
          <div><dt>Resource ID</dt><dd className="break-all font-mono">{node.resourceRef.resourceId}</dd></div>
          {node.sha256 && <div><dt>SHA-256</dt><dd className="break-all font-mono">{node.sha256}</dd></div>}
          {node.etag && <div><dt>ETag</dt><dd className="break-all font-mono">{node.etag}</dd></div>}
        </dl>
      </details>
    </aside>
  );
}
