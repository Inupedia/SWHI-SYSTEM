import type { FileRef } from './files-intent.js';

export const SWHI_FILE_CLIPBOARD_MARKER = 'swhi-files-clipboard:v1' as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SWHI_FILE_RESOURCE_PREFIX = 'swhi:file:';

export interface FileClipboardEntry {
  resourceId: string;
  name: string;
  nodeKind?: 'file' | 'folder';
  locationId?: string;
  mimeType?: string;
  sizeBytes?: number;
  versionId?: string | null;
}

export interface FileClipboardPayload {
  kind: typeof SWHI_FILE_CLIPBOARD_MARKER;
  files: FileClipboardEntry[];
}

export interface ParsedClipboardFile {
  fileRef: FileRef;
  name?: string;
  mimeType?: string;
  sizeBytes?: number;
}

function normalizeFileUuid(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const stripped = trimmed.startsWith(SWHI_FILE_RESOURCE_PREFIX)
    ? trimmed.slice(SWHI_FILE_RESOURCE_PREFIX.length)
    : trimmed;
  return UUID_RE.test(stripped) ? stripped : null;
}

/**
 * Serializes copied file/folder nodes from `apps/files` into a portable JSON envelope
 * so items can be dragged or pasted across `apps/files`, `apps/message`, and the System Clipboard.
 */
export function serializeFilesForClipboard(
  items: ReadonlyArray<{
    id: string;
    kind: 'file' | 'folder';
    name: string;
    locationId?: string;
    mimeType?: string;
    sizeBytes?: number;
    pinnedVersionId?: string | null;
  }>
): string | null {
  const files: FileClipboardEntry[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (item.kind !== 'file' && item.kind !== 'folder') continue;
    const uuid = normalizeFileUuid(item.id);
    if (!uuid || seen.has(uuid)) continue;
    seen.add(uuid);
    files.push({
      resourceId: uuid,
      name: item.name,
      ...(item.kind === 'folder' ? { nodeKind: 'folder' as const } : { nodeKind: 'file' as const }),
      ...(item.locationId ? { locationId: item.locationId } : {}),
      ...(item.mimeType ? { mimeType: item.mimeType } : {}),
      ...(typeof item.sizeBytes === 'number' ? { sizeBytes: item.sizeBytes } : {}),
      ...(item.pinnedVersionId && UUID_RE.test(item.pinnedVersionId)
        ? { versionId: item.pinnedVersionId }
        : {}),
    });
  }
  if (files.length === 0) return null;
  const payload: FileClipboardPayload = {
    kind: SWHI_FILE_CLIPBOARD_MARKER,
    files,
  };
  return JSON.stringify(payload);
}

/**
 * Serializes chat/collaboration `FileRef` attachments into the same `swhi-files-clipboard:v1`
 * envelope so chat files can be copied into the System Clipboard and dragged into `apps/files` or other chats.
 */
export function serializeFileRefsForClipboard(
  items: ReadonlyArray<{
    fileRef: FileRef;
    name?: string;
    mimeType?: string;
    sizeBytes?: number;
  }>
): string | null {
  const files: FileClipboardEntry[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const uuid = normalizeFileUuid(item.fileRef.resourceId);
    if (!uuid || seen.has(uuid)) continue;
    seen.add(uuid);
    const versionId =
      item.fileRef.revision.mode === 'pinned' && UUID_RE.test(item.fileRef.revision.versionId)
        ? item.fileRef.revision.versionId
        : null;
    const cleanName = item.name?.trim();
    files.push({
      resourceId: uuid,
      name: cleanName && cleanName.length > 0 ? cleanName : `文件 ${uuid.slice(0, 8)}`,
      nodeKind: 'file',
      ...(item.mimeType ? { mimeType: item.mimeType } : {}),
      ...(typeof item.sizeBytes === 'number' && Number.isFinite(item.sizeBytes) && item.sizeBytes >= 0
        ? { sizeBytes: Math.floor(item.sizeBytes) }
        : {}),
      ...(versionId ? { versionId } : {}),
    });
  }
  if (files.length === 0) return null;
  return JSON.stringify({
    kind: SWHI_FILE_CLIPBOARD_MARKER,
    files,
  } satisfies FileClipboardPayload);
}

/**
 * Parses `swhi-files-clipboard:v1` (or single `ResourceRef`) text into full `FileClipboardEntry[]`
 * preserving both `'file'` and `'folder'` entries plus rich metadata (`name`, `mimeType`, `sizeBytes`).
 */
export function parseClipboardNodesFromText(rawText: string): FileClipboardEntry[] | null {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;

  if (obj.kind === SWHI_FILE_CLIPBOARD_MARKER && Array.isArray(obj.files)) {
    const out: FileClipboardEntry[] = [];
    const seen = new Set<string>();
    for (const raw of obj.files) {
      if (!raw || typeof raw !== 'object') continue;
      const rec = raw as Record<string, unknown>;
      const uuid = normalizeFileUuid(rec.resourceId);
      if (!uuid || seen.has(uuid)) continue;
      seen.add(uuid);
      const nodeKind = rec.nodeKind === 'folder' ? 'folder' : 'file';
      const versionId =
        typeof rec.versionId === 'string' && UUID_RE.test(rec.versionId) ? rec.versionId : null;
      const rawName = typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : '';
      out.push({
        resourceId: uuid,
        name: rawName || (nodeKind === 'folder' ? `文件夹 ${uuid.slice(0, 8)}` : `文件 ${uuid.slice(0, 8)}`),
        nodeKind,
        ...(typeof rec.locationId === 'string' && rec.locationId.trim()
          ? { locationId: rec.locationId.trim() }
          : {}),
        ...(typeof rec.mimeType === 'string' && rec.mimeType.length > 0 && rec.mimeType.length <= 128
          ? { mimeType: rec.mimeType }
          : {}),
        ...(typeof rec.sizeBytes === 'number' && Number.isFinite(rec.sizeBytes) && rec.sizeBytes >= 0
          ? { sizeBytes: Math.floor(rec.sizeBytes) }
          : {}),
        ...(versionId ? { versionId } : {}),
      });
    }
    return out.length > 0 ? out : null;
  }

  if (
    (obj.kind === 'file' || obj.kind === 'folder') &&
    typeof obj.resourceId === 'string' &&
    obj.resourceId.startsWith(SWHI_FILE_RESOURCE_PREFIX)
  ) {
    const uuid = normalizeFileUuid(obj.resourceId);
    if (!uuid) return null;
    const nodeKind = obj.kind === 'folder' ? 'folder' : 'file';
    const rawName = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : '';
    return [
      {
        resourceId: uuid,
        name: rawName || (nodeKind === 'folder' ? `文件夹 ${uuid.slice(0, 8)}` : `文件 ${uuid.slice(0, 8)}`),
        nodeKind,
      },
    ];
  }

  return null;
}

/**
 * Parses clipboard plain text into file-only `FileRef[]` entries ready to attach in chat.
 * Folder entries are excluded here because chat attachments reference concrete `file` resources.
 */
export function parseFilesFromClipboardText(rawText: string): ParsedClipboardFile[] | null {
  const entries = parseClipboardNodesFromText(rawText);
  if (!entries) return null;
  const out: ParsedClipboardFile[] = [];
  for (const entry of entries) {
    if (entry.nodeKind === 'folder') continue;
    out.push({
      fileRef: {
        v: 1,
        resourceId: entry.resourceId,
        revision: entry.versionId
          ? { mode: 'pinned', versionId: entry.versionId }
          : { mode: 'latest' },
      },
      name: entry.name,
      ...(entry.mimeType ? { mimeType: entry.mimeType } : {}),
      ...(entry.sizeBytes !== undefined ? { sizeBytes: entry.sizeBytes } : {}),
    });
  }
  return out.length > 0 ? out : null;
}
