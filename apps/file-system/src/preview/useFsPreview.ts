import { useCallback, useEffect, useRef, useState } from 'react';
import type { FsEntry } from '@swhi/file-system-contracts';
import type { LocalMount } from '../lib/local-grants';
import { getLocalFileFromEntryId, mountIdFromLocalEntryId } from '../lib/local-grants';
import {
  isDwgEntry,
  isPreviewableEntry,
  resolveFsPreviewHandler,
  type FsPreviewKind,
} from './handlers';

export interface FsPreviewSource {
  entry: FsEntry;
  kind: FsPreviewKind;
  url: string | null;
  localFile: File | null;
  error: string | null;
  loading: boolean;
}

export function useFsPreview(options: {
  entry: FsEntry | null;
  localMounts: readonly LocalMount[];
  openEnterprise: (resourceId: string) => Promise<{ url: string }>;
  enabled?: boolean;
}) {
  const { entry, localMounts, openEnterprise, enabled = true } = options;
  const [source, setSource] = useState<FsPreviewSource | null>(null);
  const blobUrls = useRef<string[]>([]);

  const revokeAll = useCallback(() => {
    for (const url of blobUrls.current) URL.revokeObjectURL(url);
    blobUrls.current = [];
  }, []);

  useEffect(() => () => revokeAll(), [revokeAll]);

  useEffect(() => {
    let cancelled = false;
    revokeAll();

    if (!enabled || !entry) {
      setSource(null);
      return;
    }

    const kind = resolveFsPreviewHandler(entry);
    if (kind === 'none' || kind === 'folder') {
      setSource({
        entry,
        kind,
        url: null,
        localFile: null,
        error: null,
        loading: false,
      });
      return;
    }

    /* DWG / legacy Office: honest stub — never fetch or convert in this phase. */
    if ((kind === 'cad' && isDwgEntry(entry)) || kind === 'office-legacy') {
      setSource({
        entry,
        kind,
        url: null,
        localFile: null,
        error: null,
        loading: false,
      });
      return;
    }

    setSource({
      entry,
      kind,
      url: null,
      localFile: null,
      error: null,
      loading: true,
    });

    void (async () => {
      try {
        const isLocal = entry.id.startsWith('local:') || entry.sourceKind === 'local_browser';
        if (isLocal) {
          const mountId = mountIdFromLocalEntryId(entry.id);
          const mount = mountId ? localMounts.find((m) => m.id === mountId) : null;
          if (!mount) throw new Error('本地位置不可用');
          const file = await getLocalFileFromEntryId(mount, entry.id);
          if (!file) throw new Error('无法读取本地文件');
          if (cancelled) return;
          const url = URL.createObjectURL(file);
          blobUrls.current.push(url);
          setSource({
            entry,
            kind,
            url,
            localFile: file,
            error: null,
            loading: false,
          });
          return;
        }

        const resourceId = entry.resourceRef?.resourceId ?? entry.id;
        const { url } = await openEnterprise(resourceId);
        if (cancelled) return;
        setSource({
          entry,
          kind,
          url,
          localFile: null,
          error: null,
          loading: false,
        });
      } catch (err) {
        if (cancelled) return;
        setSource({
          entry,
          kind,
          url: null,
          localFile: null,
          error: err instanceof Error ? err.message : '预览不可用',
          loading: false,
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [enabled, entry, localMounts, openEnterprise, revokeAll]);

  return source;
}

export function findAdjacentPreviewable(
  entries: readonly FsEntry[],
  currentId: string | null,
  delta: -1 | 1
): FsEntry | null {
  const previewable = entries.filter(isPreviewableEntry);
  if (previewable.length === 0) return null;
  const index = previewable.findIndex((e) => e.id === currentId);
  if (index < 0) return previewable[0] ?? null;
  const next = index + delta;
  if (next < 0 || next >= previewable.length) return null;
  return previewable[next] ?? null;
}
