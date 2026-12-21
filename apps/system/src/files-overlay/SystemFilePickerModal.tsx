import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { FileRef, ResolvedBusinessResource } from '@swhi/system-contracts';
import {
  Button,
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ScrollArea,
  SearchInput,
  Spinner,
} from '@swhi/system-ui';
import { Check, ExternalLink, FileText, Upload } from '@swhi/system-ui/icons';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';

function matchesAccept(name: string, mimeType: string | undefined, accept?: readonly string[]): boolean {
  if (!accept || accept.length === 0) return true;
  const lowerName = name.toLowerCase();
  const ext = lowerName.includes('.') ? (lowerName.split('.').pop() ?? '') : '';
  const mime = (mimeType ?? '').toLowerCase();
  return accept.some((raw) => {
    const token = raw.trim().toLowerCase();
    if (!token || token === '*' || token === '*/*') return true;
    if (token.includes('/')) {
      if (token.endsWith('/*')) return mime.startsWith(token.slice(0, -1));
      return mime === token;
    }
    const clean = token.replace(/^\./, '');
    return ext === clean || lowerName.endsWith(`.${clean}`);
  });
}

export const SystemFilePickerModal: React.FC = () => {
  const workspace = useWorkspace();
  const request = useWorkspaceSnapshot((s) => s.activeFilePickRequest);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = useState('');
  const [items, setItems] = useState<ResolvedBusinessResource[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pinVersion, setPinVersion] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const loadFiles = useCallback(
    async (q: string, projectId?: string, signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({ limit: '30' });
        if (q.trim()) qs.set('q', q.trim());
        if (projectId) qs.set('projectId', projectId);
        const res = await fetch(`/api/v1/system-files/search?${qs.toString()}`, {
          credentials: 'include',
          signal,
        });
        const data = (await res.json().catch(() => null)) as {
          items?: ResolvedBusinessResource[];
          error?: { message?: string };
        } | null;
        if (!res.ok) throw new Error(data?.error?.message || '加载文件列表失败');
        setItems(Array.isArray(data?.items) ? data.items : []);
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          setError(err instanceof Error ? err.message : '加载文件列表失败');
        }
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!request) {
      setQuery('');
      setSelectedIds([]);
      setPinVersion(false);
      setError(null);
      return;
    }
    const ac = new AbortController();
    const timer = window.setTimeout(() => {
      void loadFiles(query, request.projectId, ac.signal);
    }, 150);
    return () => {
      window.clearTimeout(timer);
      ac.abort();
    };
  }, [loadFiles, query, request]);

  if (!request) return null;

  const visibleItems = items.filter((item) =>
    matchesAccept(item.title, item.mimeType, request.accept)
  );

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (!request.multiple) return [id];
      return [...prev, id].slice(0, 20);
    });
  };

  const handleUploadLocal = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setError(null);
    const csrf = workspace.api.csrf.get();
    const uploadedRefs: FileRef[] = [];
    try {
      for (const file of Array.from(files).slice(0, request.multiple ? 10 : 1)) {
        const form = new FormData();
        form.append('file', file, file.name);
        const qs = new URLSearchParams({ fileName: file.name });
        if (request.projectId) qs.set('projectId', request.projectId);
        if (request.category) qs.set('category', request.category);
        const res = await fetch(`/api/v1/system-files/upload?${qs.toString()}`, {
          method: 'POST',
          credentials: 'include',
          headers: csrf ? { 'x-csrf-token': csrf } : undefined,
          body: form,
        });
        const data = (await res.json().catch(() => null)) as {
          item?: { ref?: FileRef; versionId?: string | null };
          error?: { message?: string };
        } | null;
        if (!res.ok || !data?.item?.ref) {
          throw new Error(data?.error?.message || `上传 ${file.name} 失败`);
        }
        const ref: FileRef =
          pinVersion && data.item.versionId
            ? {
                v: 1,
                resourceId: data.item.ref.resourceId,
                revision: { mode: 'pinned', versionId: data.item.versionId },
              }
            : data.item.ref;
        uploadedRefs.push(ref);
      }
      if (uploadedRefs.length > 0) {
        workspace.filesIntentRouter.resolveHostPick(request.intentSessionId, uploadedRefs);
        workspace.closeQuickFilePicker();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '上传文件失败');
    } finally {
      setUploading(false);
    }
  };

  const handleConfirm = () => {
    const selectedItems = visibleItems.filter((item) => selectedIds.includes(item.ref.id));
    if (selectedItems.length === 0) return;
    const refs: FileRef[] = selectedItems.map((item) => {
      const meta = (item.metadata ?? {}) as Record<string, unknown>;
      const verId = typeof meta.versionId === 'string' ? meta.versionId : null;
      if (pinVersion && verId) {
        return { v: 1, resourceId: item.ref.id, revision: { mode: 'pinned', versionId: verId } };
      }
      return { v: 1, resourceId: item.ref.id, revision: { mode: 'latest' } };
    });
    workspace.filesIntentRouter.resolveHostPick(request.intentSessionId, refs);
    workspace.closeQuickFilePicker();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          workspace.filesIntentRouter.cancelHostPick(request.intentSessionId);
          workspace.closeQuickFilePicker();
        }
      }}
    >
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>选择或上传附件</DialogTitle>
          <DialogDescription>
            直接从企业文件选取，或上传本地文件到安全托管空间，无需离开当前窗口。
          </DialogDescription>
        </DialogHeader>

        <input
          ref={uploadInputRef}
          type="file"
          multiple={request.multiple}
          className="hidden"
          onChange={(e) => {
            void handleUploadLocal(e.target.files);
            e.target.value = '';
          }}
        />

        <div className="flex items-center gap-2">
          <div className="flex-1">
            <SearchInput
              size="sm"
              value={query}
              onChange={setQuery}
              onClear={() => setQuery('')}
              placeholder="按文件名搜索授权文件…"
              aria-label="搜索企业文件"
            />
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={uploading}
            onClick={() => uploadInputRef.current?.click()}
          >
            <Upload className="mr-1.5 size-4" />
            {uploading ? '上传中…' : '上传本地文件'}
          </Button>
        </div>

        {error ? (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-supporting text-destructive">
            {error}
          </p>
        ) : null}

        <ScrollArea className="h-72 rounded-xl border border-border bg-canvas/50 p-1.5">
          {loading ? (
            <div className="flex h-60 items-center justify-center gap-2 text-supporting text-muted-foreground">
              <Spinner />
              <span>加载文件中…</span>
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="flex h-60 flex-col items-center justify-center gap-2 text-center text-supporting text-muted-foreground">
              <FileText className="size-7 opacity-50" />
              <p>{query.trim() ? '没有匹配的文件' : '暂无可选文件，可直接上传本地文件'}</p>
            </div>
          ) : (
            <div className="space-y-1">
              {visibleItems.map((item) => {
                const selected = selectedIds.includes(item.ref.id);
                return (
                  <button
                    key={item.ref.id}
                    type="button"
                    onClick={() => toggleItem(item.ref.id)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors',
                      selected
                        ? 'bg-primary/12 text-foreground ring-1 ring-primary/40'
                        : 'hover:bg-muted/75'
                    )}
                  >
                    <span
                      className={cn(
                        'flex size-5 shrink-0 items-center justify-center rounded-md border',
                        selected
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-card'
                      )}
                    >
                      {selected ? <Check className="size-3.5" /> : null}
                    </span>
                    <FileText className="size-4 shrink-0 text-primary" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-control font-medium text-foreground">
                        {item.title}
                      </span>
                      {item.subtitle ? (
                        <span className="block truncate text-caption text-muted-foreground tabular">
                          {item.subtitle}
                        </span>
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </ScrollArea>

        <div className="flex items-center justify-between gap-2 text-supporting">
          <label className="flex cursor-pointer items-center gap-2 text-muted-foreground">
            <input
              type="checkbox"
              checked={pinVersion}
              onChange={(e) => setPinVersion(e.target.checked)}
              className="rounded border-border"
            />
            <span>锁定当前文件版本（防止后续覆盖）</span>
          </label>
          <Button
            type="button"
            size="xs"
            variant="ghost"
            onClick={() =>
              workspace.filesIntentRouter.escalatePickToFilesWorkspace(request.intentSessionId)
            }
          >
            <ExternalLink className="mr-1 size-3.5" />
            在「文件」中浏览
          </Button>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              workspace.filesIntentRouter.cancelHostPick(request.intentSessionId);
              workspace.closeQuickFilePicker();
            }}
          >
            取消
          </Button>
          <Button type="button" disabled={selectedIds.length === 0 || uploading} onClick={handleConfirm}>
            确定选择{selectedIds.length > 0 ? ` (${selectedIds.length})` : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
