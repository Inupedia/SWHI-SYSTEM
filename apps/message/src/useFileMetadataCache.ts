import { useEffect, useMemo, useRef, useState } from 'react';
import type { BusinessResourceRef, FileRef, MessageItem } from '@swhi/system-contracts';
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
  subtitle?: string;
}

export function useFileMetadataCache(
  enabled: boolean,
  messages: readonly MessageItem[],
  draftAttachments: readonly FileRef[]
): Record<string, FileCardMeta> {
  const [cache, setCache] = useState<Record<string, FileCardMeta>>({});
  const requestedRef = useRef<Set<string>>(new Set());

  const allRefs = useMemo(() => {
    const byKey = new Map<string, FileRef>();
    for (const att of draftAttachments) byKey.set(fileRefKey(att), att);
    for (const msg of messages) {
      for (const att of msg.attachments) byKey.set(fileRefKey(att), att);
    }
    return Array.from(byKey.entries());
  }, [draftAttachments, messages]);

  useEffect(() => {
    if (!enabled) return;
    const missing = allRefs.filter(([key]) => !requestedRef.current.has(key));
    if (missing.length === 0) return;

    const batch = missing.slice(0, 50);
    for (const [key] of batch) requestedRef.current.add(key);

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
        for (let i = 0; i < batch.length; i += 1) {
          const [key, fileRef] = batch[i]!;
          const item =
            resolved.find(
              (r) =>
                r.ref.id === fileRef.resourceId &&
                (fileRef.revision.mode !== 'pinned' ||
                  !r.ref.versionId ||
                  r.ref.versionId === fileRef.revision.versionId)
            ) ?? resolved[i];
          if (!item) continue;
          const meta = (item.metadata ?? {}) as Record<string, unknown>;
          const rawName = typeof item.title === 'string' && item.title.trim() ? item.title.trim() : '';
          const fallbackPattern = /^file:[0-9a-f-]+$/i;
          const name =
            rawName && !fallbackPattern.test(rawName)
              ? rawName
              : `文件 ${fileRef.resourceId.slice(0, 8)}`;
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
            subtitle: item.subtitle,
          };
        }
        if (Object.keys(updates).length > 0) {
          setCache((prev) => ({ ...prev, ...updates }));
        }
      })
      .catch(() => {
        for (const [key] of batch) requestedRef.current.delete(key);
      });

    return () => {
      cancelled = true;
    };
  }, [allRefs, enabled]);

  return cache;
}
