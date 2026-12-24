import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { QuickFilePickRequest } from '../application-host/files-intent-router';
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
  FeedbackModal,
  MiddleTruncate,
  ScrollArea,
  SearchInput,
  Spinner,
} from '@swhi/system-ui';
import { Check, ExternalLink, FileText, Upload, X } from '@swhi/system-ui/icons';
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
  const request = useWorkspaceSnapshot((s) => s.activeFilePickRequest);
  return request ? <Picker key={request.intentSessionId} request={request} /> : null;
};

function Picker({ request }: { request: QuickFilePickRequest }) {
  const workspace = useWorkspace();
  const upload = useRef<AbortController | null>(null);
  useEffect(() => () => upload.current?.abort(), []);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = useState('');
  const [items, setItems] = useState<ResolvedBusinessResource[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pinVersion, setPinVersion] = useState(false);
  const [selected, setSelected] = useState<ResolvedBusinessResource[]>([]);
  const selectedIds = selected.map(item => item.ref.id);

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
        if (!signal?.aborted) setItems(Array.isArray(data?.items) ? data.items : []);
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          setError(err instanceof Error ? err.message : '加载文件列表失败');
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    const ac = new AbortController();
    const timer = window.setTimeout(() => {
      void loadFiles(query, request.projectId, ac.signal);
    }, 150);
    return () => {
      window.clearTimeout(timer);
      ac.abort();
    };
  }, [loadFiles, query, request]);

  const visibleItems = items.filter((item) =>
    matchesAccept(item.title, item.mimeType, request.accept)
  );

  const toggleItem = (item: ResolvedBusinessResource) => {
    setError(null);
    if (selectedIds.includes(item.ref.id)) {
      setSelected(selected.filter(other => other.ref.id !== item.ref.id));
    } else if (request.multiple && selected.length >= 20) {
      setError('最多选择 20 个文件，请先移除部分文件');
    } else {
      setSelected(request.multiple ? [...selected, item] : [item]);
    }
  };

  const handleUploadLocal = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (files.length > (request.multiple ? 10 : 1)) {
      setError('所选文件过多，请分批上传');
      return;
    }
    const ac = new AbortController();
    upload.current = ac;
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
          signal: ac.signal,
        });
        const data = (await res.json().catch(() => null)) as {
          item?: { ref?: FileRef; versionId?: string | null };
          error?: { message?: string };
        } | null;
        if (ac.signal.aborted) return;
        if (!res.ok || !data?.item?.ref) {
          throw new Error(data?.error?.message || `上传 ${file.name} 失败`);
        }
        if (pinVersion && !data.item.versionId && data.item.ref.revision.mode !== 'pinned') {
          throw new Error(`${file.name} 已上传，未能固定版本，请从文件列表重新选择`);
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
      if (!ac.signal.aborted) setError(err instanceof Error ? err.message : '上传文件失败');
    } finally {
      if (!ac.signal.aborted) setUploading(false);
    }
  };

  const handleConfirm = () => {
    const selectedItems = selected;
    if (pinVersion && selectedItems.some(item => !item.metadata?.versionId)) {
      setError('部分文件没有可锁定的版本，请重新选择或取消锁定');
      return;
    }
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
          <DialogTitle>添加附件</DialogTitle>
          <DialogDescription>
            {request.projectId ? '从当前项目中选择，或上传本地文件。' : '从有权访问的文件中选择，或上传本地文件。'}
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
            disabled={uploading || selected.length > 0}
            onClick={() => uploadInputRef.current?.click()}
          >
            <Upload className="mr-1.5 size-4" />
            {uploading ? '上传中…' : '上传本地文件'}
          </Button>
        </div>

        {selected.length > 0 && (
          <div className="flex gap-1.5 overflow-x-auto" aria-label="已选文件">
            {selected.map(file => (
              <button key={file.ref.id} type="button" aria-label={`移除 ${file.title}`}
                onClick={() => toggleItem(file)}
                className="flex max-w-48 shrink-0 items-center gap-2 rounded-md bg-primary/10 px-2 py-1 text-supporting text-primary dark:text-blue-200">
                <MiddleTruncate text={file.title} className="min-w-0 flex-1" /><X className="size-3.5 shrink-0" />
              </button>
            ))}
          </div>
        )}
        <FeedbackModal
          open={Boolean(error)}
          resetKey={error}
          tone="error"
          title="文件选择失败"
          message={error ?? ''}
          onDismiss={() => setError(null)}
        />

        <ScrollArea className="h-[min(36vh,288px)] rounded-lg border border-border bg-canvas/50 p-1.5">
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
                    aria-pressed={selected}
                    disabled={uploading}
                    type="button"
                    onClick={() => toggleItem(item)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-md px-3 py-2 text-left transition-colors',
                      selected
                        ? 'bg-primary/12 text-foreground ring-1 ring-primary/40'
                        : 'hover:bg-muted/75'
                    )}
                  >
                    <span
                      className={cn(
                        'flex size-5 shrink-0 items-center justify-center rounded-xs border',
                        selected
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-card'
                      )}
                    >
                      {selected ? <Check className="size-3.5" /> : null}
                    </span>
                    <FileText className="size-4 shrink-0 text-primary dark:text-blue-200" />
                    <span className="min-w-0 flex-1">
                      <MiddleTruncate
                        text={item.title}
                        className="block text-control font-medium text-foreground"
                      />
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
              disabled={uploading}
              onChange={(e) => setPinVersion(e.target.checked)}
              className="rounded border-border"
            />
            <span>固定当前版本</span>
          </label>
          <Button
            type="button"
            size="xs"
            variant="ghost"
            disabled={uploading}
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
            添加{selectedIds.length > 0 ? ` (${selectedIds.length})` : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
