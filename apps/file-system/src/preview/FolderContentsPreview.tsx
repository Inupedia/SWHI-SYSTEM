import { useEffect, useState } from 'react';
import { FileGlyph } from '@swhi/system-ui';
import type { FsEntry } from '@swhi/file-system-contracts';

const PREVIEW_LIMIT = 50;

export interface FolderContentsPreviewProps {
  folder: FsEntry;
  listDirPreview: (parentId: string) => Promise<FsEntry[]>;
}

export function FolderContentsPreview({ folder, listDirPreview }: FolderContentsPreviewProps) {
  const [entries, setEntries] = useState<FsEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setEntries(null);
    void listDirPreview(folder.id)
      .then((next) => {
        if (cancelled) return;
        setEntries(next);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setEntries([]);
        setError(err instanceof Error ? err.message : '无法列出内容');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [folder.id, listDirPreview]);

  const total = entries?.length ?? 0;
  const visible = entries?.slice(0, PREVIEW_LIMIT) ?? [];
  const overflow = Math.max(0, total - visible.length);

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5 overflow-hidden p-2">
      <div className="flex shrink-0 items-center gap-2">
        <FileGlyph kind="folder" name={folder.name} size="lg" />
        <div className="min-w-0">
          <div className="truncate text-control font-semibold text-foreground">{folder.name}</div>
          <div className="text-caption tabular text-muted-foreground">
            {loading ? '加载中…' : error ? error : `${total} 个项目`}
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {loading ? (
          <p className="px-1 py-3 text-caption text-muted-foreground">正在读取文件夹…</p>
        ) : error ? null : total === 0 ? (
          <p className="px-1 py-3 text-caption text-muted-foreground">空文件夹</p>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {visible.map((child) => (
              <li
                key={child.id}
                className="flex min-w-0 items-center gap-1.5 rounded-sm px-1 py-0.5"
              >
                <FileGlyph
                  kind={child.kind}
                  name={child.name}
                  mimeType={child.mimeType}
                  size="sm"
                />
                <span className="min-w-0 truncate text-caption text-foreground">{child.name}</span>
              </li>
            ))}
            {overflow > 0 ? (
              <li className="px-1 py-1 text-caption text-muted-foreground">还有 {overflow} 项</li>
            ) : null}
          </ul>
        )}
      </div>
    </div>
  );
}
