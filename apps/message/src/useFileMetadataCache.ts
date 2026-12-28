import { useEffect, useMemo, useState } from 'react';
import type {
  BusinessResourceRef,
  FileAccessTier,
  FileRef,
  MessageItem,
  ParsedClipboardFile,
} from '@swhi/system-contracts';
import { resolveResources } from './api';
import { fileRefKey } from './chat-format';

export interface FileCardMeta {
  name: string;
  extension?: string;
  mimeType?: string;
  sizeBytes?: number;
  version?: number;
  versionId?: string | null;
  status: 'available' | 'forbidden' | 'not_found' | 'unavailable';
  unavailableReason?: string;
  deniedReason?: string;
  canReveal?: boolean;
  canDownload?: boolean;
  accessTier?: FileAccessTier;
  watermark?: boolean;
  subtitle?: string;
}

const MAX_OPTIMISTIC_SEEDS = 100;
const optimisticClipboardSeeds = new Map<string, FileCardMeta>();

export function seedOptimisticFileClipboardMeta(
  entries: readonly ParsedClipboardFile[]
): void {
  for (const item of entries) {
    const cleanName = item.name?.trim();
    if (!cleanName) continue;
    if (optimisticClipboardSeeds.size >= MAX_OPTIMISTIC_SEEDS) {
      const oldestKey = optimisticClipboardSeeds.keys().next().value;
      if (oldestKey !== undefined) optimisticClipboardSeeds.delete(oldestKey);
    }
    const ext = cleanName.includes('.') ? cleanName.split('.').pop() : undefined;
    optimisticClipboardSeeds.set(fileRefKey(item.fileRef), {
      name: cleanName,
      ...(ext ? { extension: ext } : {}),
      ...(item.mimeType ? { mimeType: item.mimeType } : {}),
      ...(item.sizeBytes !== undefined ? { sizeBytes: item.sizeBytes } : {}),
      status: 'available',
    });
  }
}

export function clearOptimisticFileClipboardMeta(): void {
  optimisticClipboardSeeds.clear();
}

export function useFileMetadataCache(
  enabled: boolean,
  messages: readonly MessageItem[],
  draftAttachments: readonly FileRef[]
): Record<string, FileCardMeta> {
  const [cache, setCache] = useState<Record<string, FileCardMeta>>({});

  const allRefs = useMemo(() => {
    const byKey = new Map<string, FileRef>();
    for (const att of draftAttachments) byKey.set(fileRefKey(att), att);
    for (const msg of messages) {
      for (const att of msg.attachments) byKey.set(fileRefKey(att), att);
    }
    return Array.from(byKey.entries());
  }, [draftAttachments, messages]);

  useEffect(() => {
    if (!enabled) {
      if (Object.keys(cache).length) setCache({});
      return;
    }
    const missing = allRefs.filter(([key]) => !cache[key]);
    if (missing.length === 0) return;

    const batch = missing.slice(0, 50);

    const reqRefs: BusinessResourceRef[] = batch.map(([, ref]) => ({
      v: 1,
      type: 'file',
      id: ref.resourceId,
      provider: 'files.workspace',
      ...(ref.revision.mode === 'pinned' ? { versionId: ref.revision.versionId } : {}),
    }));

    let cancelled = false;
    void resolveResources(reqRefs)
      .then((resolved) => {
        if (cancelled) return;
        const updates: Record<string, FileCardMeta> = {};
        for (const [key, fileRef] of batch) {
          const versionId = fileRef.revision.mode === 'pinned' ? fileRef.revision.versionId : undefined;
          const item = resolved.find((r) =>
            r.ref.type === 'file' && r.ref.id === fileRef.resourceId && r.ref.versionId === versionId
          );
          if (!item) {
            updates[key] = { status: 'unavailable', name: '文件信息暂不可用' };
            continue;
          }
          const meta = (item.metadata ?? {}) as Record<string, unknown>;
          const rawName = typeof item.title === 'string' && item.title.trim() ? item.title.trim() : '';
          const fallbackPattern = /^file:[0-9a-f-]+$/i;
          const name =
            rawName && !fallbackPattern.test(rawName)
              ? rawName
              : '文件附件';
          updates[key] = {
            name,
            extension: typeof meta.extension === 'string' ? meta.extension : undefined,
            mimeType: item.mimeType ?? (typeof meta.mimeType === 'string' ? meta.mimeType : undefined),
            sizeBytes: typeof meta.sizeBytes === 'number' ? meta.sizeBytes : undefined,
            version: typeof meta.version === 'number' ? meta.version : undefined,
            versionId: typeof meta.versionId === 'string' ? meta.versionId : undefined,
            status: item.status,
            unavailableReason:
              typeof meta.unavailableReason === 'string' ? meta.unavailableReason : undefined,
            deniedReason: typeof meta.deniedReason === 'string' ? meta.deniedReason : undefined,
            canReveal:
              typeof meta.canReveal === 'boolean'
                ? meta.canReveal
                : item.actions.some((a) => a.kind === 'reveal'),
            canDownload:
              typeof meta.canDownload === 'boolean'
                ? meta.canDownload
                : item.actions.some((a) => a.kind === 'download'),
            accessTier:
              meta.accessTier === 'full' ||
              meta.accessTier === 'download_watermarked' ||
              meta.accessTier === 'preview_only' ||
              meta.accessTier === 'preview_only_timed'
                ? meta.accessTier
                : undefined,
            watermark: typeof meta.watermark === 'boolean' ? meta.watermark : undefined,
            subtitle: item.subtitle,
          };
        }
        if (Object.keys(updates).length > 0) {
          setCache((prev) => ({ ...prev, ...updates }));
        }
      })
      .catch(() => {
        if (cancelled) return;
        setCache((prev) => {
          const next = { ...prev };
          for (const [key] of batch) next[key] = { status: 'unavailable', name: '文件信息暂不可用' };
          return next;
        });
      });

    return () => {
      cancelled = true;
    };
  }, [allRefs, enabled, cache]);

  return useMemo(() => {
    if (optimisticClipboardSeeds.size === 0) return cache;
    const merged: Record<string, FileCardMeta> = { ...cache };
    for (const [key] of allRefs) {
      if (!merged[key]) {
        const seed = optimisticClipboardSeeds.get(key);
        if (seed) merged[key] = seed;
      }
    }
    return merged;
  }, [allRefs, cache]);
}
