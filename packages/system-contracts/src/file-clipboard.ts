import type { FileRef } from './files-intent.js';

export const SWHI_FILE_CLIPBOARD_MARKER = 'swhi-files-clipboard:v1' as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SWHI_FILE_RESOURCE_PREFIX = 'swhi:file:';

export interface FileClipboardEntry {
  resourceId: string;
  name: string;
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
 * Serializes copied file nodes into a portable JSON text envelope so files copied
 * in `apps/files` can be pasted directly into `apps/message` (even across origins).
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
    if (item.kind !== 'file') continue;
    const uuid = normalizeFileUuid(item.id);
    if (!uuid || seen.has(uuid)) continue;
    seen.add(uuid);
    files.push({
      resourceId: uuid,
      name: item.name,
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
 * Parses clipboard plain text copied via `apps/files` ("复制" or "复制资源引用")
 * into typed `FileRef[]` entries ready to attach in chat.
 * Returns `null` for ordinary text so normal paste behavior is untouched.
 */
export function parseFilesFromClipboardText(rawText: string): ParsedClipboardFile[] | null {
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
    const out: ParsedClipboardFile[] = [];
    const seen = new Set<string>();
    for (const raw of obj.files) {
      if (!raw || typeof raw !== 'object') continue;
      const rec = raw as Record<string, unknown>;
      const uuid = normalizeFileUuid(rec.resourceId);
      if (!uuid || seen.has(uuid)) continue;
      seen.add(uuid);
      const versionId =
        typeof rec.versionId === 'string' && UUID_RE.test(rec.versionId) ? rec.versionId : null;
      out.push({
        fileRef: {
          v: 1,
          resourceId: uuid,
          revision: versionId ? { mode: 'pinned', versionId } : { mode: 'latest' },
        },
        ...(typeof rec.name === 'string' && rec.name.trim() ? { name: rec.name.trim() } : {}),
      });
    }
    return out.length > 0 ? out : null;
  }

  // Also accept a single ResourceRef JSON copied via "复制资源引用"
  if (
    obj.kind === 'file' &&
    typeof obj.resourceId === 'string' &&
    obj.resourceId.startsWith(SWHI_FILE_RESOURCE_PREFIX)
  ) {
    const uuid = normalizeFileUuid(obj.resourceId);
    if (!uuid) return null;
    return [
      {
        fileRef: { v: 1, resourceId: uuid, revision: { mode: 'latest' } },
        ...(typeof obj.name === 'string' && obj.name.trim() ? { name: obj.name.trim() } : {}),
      },
    ];
  }

  return null;
}
