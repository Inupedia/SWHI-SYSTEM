import type { FsEntry } from '@swhi/file-system-contracts';
import type { ResourceRef } from '@swhi/system-contracts';

/** MIME for dragging FS entries onto the staging shelf (and future drop targets). */
export const FS_ENTRIES_DRAG_MIME = 'application/x-swhi-fs-entries';

export interface FsDragEntrySnapshot {
  id: string;
  name: string;
  kind: FsEntry['kind'];
  sizeBytes?: number;
  mimeType?: string;
  resourceRef?: ResourceRef | null;
}

export interface FsEntriesDragPayload {
  version: 1;
  section: string;
  entries: FsDragEntrySnapshot[];
}

export function snapshotFsEntry(entry: FsEntry): FsDragEntrySnapshot {
  return {
    id: entry.id,
    name: entry.name,
    kind: entry.kind,
    sizeBytes: entry.sizeBytes,
    mimeType: entry.mimeType,
    resourceRef: entry.resourceRef ?? null,
  };
}

export function encodeFsEntriesDrag(
  section: string,
  entries: readonly FsEntry[]
): string {
  const payload: FsEntriesDragPayload = {
    version: 1,
    section,
    entries: entries.map(snapshotFsEntry),
  };
  return JSON.stringify(payload);
}

export function parseFsEntriesDrag(raw: string): FsEntriesDragPayload | null {
  try {
    const data = JSON.parse(raw) as FsEntriesDragPayload;
    if (data?.version !== 1 || !Array.isArray(data.entries) || typeof data.section !== 'string') {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

export function dataTransferHasFsEntries(dt: DataTransfer | null | undefined): boolean {
  if (!dt) return false;
  return Array.from(dt.types).includes(FS_ENTRIES_DRAG_MIME);
}
