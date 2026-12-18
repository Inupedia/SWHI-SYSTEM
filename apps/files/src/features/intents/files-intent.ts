import {
  FileRefSchema,
  ProjectFileCategorySchema,
  type FileNode,
  type FileRef,
  type FilesPickPurpose,
  type ProjectFileCategory,
  type StorageLocation,
} from '@swhi/system-contracts';
import {
  getFilePreviewUrl,
  getFileVersionContentUrl,
  getFileVersionPreviewUrl,
  type FileVersion,
  type ResolveReferenceResponse,
} from '../../api';
import { resolveFileHandler } from '../../file-handlers';
import type { PreviewTarget } from '../preview/types';

export type FilesReferenceMode = 'open' | 'preview' | 'reveal';

export interface PickerIntentRoute {
  kind: 'picker';
  intentSessionId: string;
  purpose: FilesPickPurpose;
  multiple: boolean;
  accept: string[];
  projectId?: string;
  category?: ProjectFileCategory;
}

export interface PickerCancelIntentRoute {
  kind: 'picker-cancel';
  intentSessionId: string;
  reason?: string;
}

export interface ReferenceIntentRoute {
  kind: 'reference';
  mode: FilesReferenceMode;
  ref: FileRef;
}

export interface InvalidReferenceIntentRoute {
  kind: 'invalid-reference';
  mode: FilesReferenceMode;
  message: string;
}

export type FilesIntentRoute =
  | PickerIntentRoute
  | PickerCancelIntentRoute
  | ReferenceIntentRoute
  | InvalidReferenceIntentRoute;

function unwrapRoute(rawRoute: string): URL | null {
  try {
    const url = new URL(rawRoute, 'https://files.invalid');
    const nested = url.searchParams.get('swhi_route');
    if (nested && nested.startsWith('/')) {
      return new URL(nested, 'https://files.invalid');
    }
    return url;
  } catch {
    return null;
  }
}

/**
 * Parses Host-dispatched or direct URL query intent routes for Picker and Reference Direct modes.
 * Returns `null` for standard directory/view routes so normal navigation proceeds unchanged.
 */
export function parseFilesIntentRoute(rawRoute: string): FilesIntentRoute | null {
  const url = unwrapRoute(rawRoute);
  if (!url) return null;

  const mode = url.searchParams.get('mode');
  if (!mode) return null;

  if (mode === 'picker') {
    const intentSessionId = url.searchParams.get('intentSessionId')?.trim() ?? '';
    if (!intentSessionId) return null;
    const rawPurpose = url.searchParams.get('purpose');
    const purpose: FilesPickPurpose = rawPurpose === 'submission' ? 'submission' : 'reference';
    const rawMultiple = url.searchParams.get('multiple');
    const multiple = rawMultiple === '1' || rawMultiple === 'true';
    const rawAccept = url.searchParams.get('accept') ?? '';
    const accept = rawAccept
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
    const projectId = url.searchParams.get('projectId')?.trim() || undefined;
    const rawCategory = url.searchParams.get('category')?.trim() || undefined;
    const parsedCategory = rawCategory ? ProjectFileCategorySchema.safeParse(rawCategory) : null;
    const category = parsedCategory?.success ? parsedCategory.data : undefined;
    return {
      kind: 'picker',
      intentSessionId,
      purpose,
      multiple,
      accept,
      ...(projectId ? { projectId } : {}),
      ...(category ? { category } : {}),
    };
  }

  if (mode === 'picker-cancel') {
    const intentSessionId = url.searchParams.get('intentSessionId')?.trim() ?? '';
    if (!intentSessionId) return null;
    const reason = url.searchParams.get('reason')?.trim() || undefined;
    return {
      kind: 'picker-cancel',
      intentSessionId,
      ...(reason ? { reason } : {}),
    };
  }

  if (mode === 'open' || mode === 'preview' || mode === 'reveal') {
    const resourceId = url.searchParams.get('resourceId')?.trim() ?? '';
    const revisionMode = url.searchParams.get('revisionMode')?.trim() ?? 'latest';
    const versionId = url.searchParams.get('versionId')?.trim() ?? '';

    const candidate =
      revisionMode === 'pinned'
        ? {
            v: 1 as const,
            resourceId,
            revision: { mode: 'pinned' as const, versionId },
          }
        : revisionMode === 'latest'
          ? {
              v: 1 as const,
              resourceId,
              revision: { mode: 'latest' as const },
            }
          : null;

    const checked = candidate ? FileRefSchema.safeParse(candidate) : null;
    if (!checked || !checked.success) {
      return {
        kind: 'invalid-reference',
        mode,
        message: '文件引用参数不完整或格式无效，无法定位目标文件。',
      };
    }

    return {
      kind: 'reference',
      mode,
      ref: checked.data,
    };
  }

  return null;
}

/**
 * Checks whether a file matches the requested `accept` filter list (extensions like `.pdf`/`pdf`,
 * exact MIME types like `application/pdf`, or MIME wildcards like `image/*`).
 */
export function matchesAcceptFilter(
  file: Pick<FileNode, 'extension' | 'mimeType' | 'name'>,
  accept: readonly string[]
): boolean {
  if (accept.length === 0) return true;
  const normalizedExt = file.extension.trim().replace(/^\./, '').toLowerCase();
  const normalizedName = file.name.trim().toLowerCase();
  const normalizedMime = file.mimeType.trim().toLowerCase();

  return accept.some((rawToken) => {
    const token = rawToken.trim().toLowerCase();
    if (!token || token === '*' || token === '*/*') return true;
    if (token.includes('/')) {
      if (token.endsWith('/*')) {
        const prefix = token.slice(0, -1);
        return normalizedMime.startsWith(prefix);
      }
      return normalizedMime === token;
    }
    const cleanExt = token.replace(/^\./, '');
    if (!cleanExt) return false;
    return normalizedExt === cleanExt || normalizedName.endsWith(`.${cleanExt}`);
  });
}

export function isManagedSpaceNode(
  node: Pick<FileNode, 'locationId' | 'capabilities'>,
  locationsById: ReadonlyMap<string, StorageLocation>
): boolean {
  const loc = locationsById.get(node.locationId);
  if (loc) return loc.mode === 'managed';
  // Fallback when locations list is still loading: managed_posix nodes always receive `copy`
  return node.capabilities.includes('copy');
}

export interface PickerEligibility {
  eligible: boolean;
  reason?: string;
}

/**
 * Evaluates whether a node can be selected in Picker mode.
 * - Folders cannot be selected directly (double-click navigates into them).
 * - Non-active (trashed/missing) nodes are ineligible.
 * - `submission` strictly requires active managed space files (blocks NAS read-only / local).
 * - `reference` also enforces managed space eligibility aligned with `POST /api/v1/references`.
 * - `accept` filters by extension or MIME pattern.
 */
export function getPickerNodeEligibility(
  node: FileNode,
  locationsById: ReadonlyMap<string, StorageLocation>,
  picker: { purpose: FilesPickPurpose; accept: readonly string[] }
): PickerEligibility {
  if (node.kind === 'folder') {
    return { eligible: false, reason: '文件夹不可直接选作文件，双击可进入目录浏览' };
  }
  if (node.status !== 'active') {
    return { eligible: false, reason: '仅支持选择正常活跃文件（回收站或异常文件不可选）' };
  }
  if (!isManagedSpaceNode(node, locationsById)) {
    return {
      eligible: false,
      reason:
        picker.purpose === 'submission'
          ? '正式提资仅支持选择企业托管空间中的活跃文件（不支持 NAS 只读来源）'
          : '仅支持选择企业托管空间中的活跃文件生成跨应用引用',
    };
  }
  if (!matchesAcceptFilter(node, picker.accept)) {
    return {
      eligible: false,
      reason: `文件类型不符合要求（允许：${picker.accept.join('、')}）`,
    };
  }
  return { eligible: true };
}

/**
 * Deterministic Idempotency-Key per picker session + file + purpose + mode so retries after partial
 * network failure hit the server idempotency cache cleanly without 409 payload mismatch.
 */
export function createReferenceIdempotencyKey(
  intentSessionId: string,
  nodeId: string,
  purpose: FilesPickPurpose,
  mode: 'latest' | 'pinned',
  versionId?: string | null
): string {
  const base = `pick:${intentSessionId}:${nodeId}:${purpose}:${mode}`;
  return versionId ? `${base}:${versionId.slice(0, 8)}` : base;
}

export type AvailableReferenceResolution = Extract<
  ResolveReferenceResponse,
  { status: 'available' }
>;

export type UnavailableReferenceResolution = Extract<
  ResolveReferenceResponse,
  { status: 'unavailable' }
>;

/**
 * Builds a `PreviewTarget` from a `POST /api/v1/references/resolve` available response,
 * strictly routing pinned refs through `/api/v1/files/:id/versions/:versionId/content` and
 * `/api/v1/files/:id/versions/:versionId/preview/:representation` without ever falling back to latest.
 */
export function buildPreviewTargetFromResolvedReference(
  resolved: AvailableReferenceResolution,
  locationsById: ReadonlyMap<string, StorageLocation>
): PreviewTarget {
  const { metadata, actions, ref } = resolved;
  const locName = locationsById.get(metadata.locationId)?.name ?? metadata.locationId;
  const renderer = resolveFileHandler(metadata.extension, metadata.mimeType)?.renderer;
  const isPinned = ref.revision.mode === 'pinned';
  const pinnedVersionId = ref.revision.mode === 'pinned' ? ref.revision.versionId : undefined;

  const versionSuffix = isPinned
    ? metadata.accessibleViaRetention
      ? `正式提资保留版本 V${metadata.version}（原文件在回收站）`
      : metadata.retentionState === 'pinned_submission'
        ? `锁定版本 V${metadata.version} · 提资锁定`
        : metadata.retentionState === 'pending_submission'
          ? `锁定版本 V${metadata.version} · 待业务确认`
          : `锁定版本 V${metadata.version}`
    : `最新版 V${metadata.version}`;

  const directDownloadUrl =
    isPinned && pinnedVersionId
      ? getFileVersionContentUrl(metadata.id, pinnedVersionId, { download: true, recordRecent: false })
      : `${metadata.contentUrl}${metadata.contentUrl.includes('?') ? '&' : '?'}download=1`;

  let officePreviewUrl: string | undefined;
  let worksheetPreviewUrl: string | undefined;
  let drawingPreviewUrl: string | undefined;

  if (metadata.previewRepresentation === 'office' && metadata.previewUrl) {
    officePreviewUrl = metadata.previewUrl;
  } else if (metadata.previewRepresentation === 'worksheet' && metadata.previewUrl) {
    worksheetPreviewUrl = metadata.previewUrl;
    officePreviewUrl =
      isPinned && pinnedVersionId
        ? getFileVersionPreviewUrl(metadata.id, pinnedVersionId, 'office')
        : getFilePreviewUrl(metadata.id, 'office');
  } else if (metadata.previewRepresentation === 'drawing' && metadata.previewUrl) {
    drawingPreviewUrl = metadata.previewUrl;
  }

  return {
    id: metadata.id,
    name: metadata.name,
    extension: metadata.extension,
    mimeType: metadata.mimeType,
    sizeBytes: metadata.sizeBytes,
    sourceLabel: `${locName} · ${versionSuffix}`,
    readOnly: true,
    contentUrl: metadata.contentUrl,
    directDownloadUrl,
    allowDownload: actions.includes('download'),
    officePreviewUrl,
    worksheetPreviewUrl,
    drawingPreviewUrl,
    thumbnailKey:
      renderer === 'cad' || renderer === 'bim'
        ? `${metadata.id}:${metadata.versionId ?? metadata.etag ?? metadata.updatedAt}`
        : undefined,
    resourceRefJson: JSON.stringify(ref, null, 2),
    sha256: metadata.sha256,
    versionId: metadata.versionId ?? undefined,
  };
}

/**
 * Builds a `PreviewTarget` for inspecting a specific historical version from `FileInspector`,
 * strictly using the immutable `versionId` content & preview endpoints.
 */
export function buildPreviewTargetFromVersion(
  node: FileNode,
  version: FileVersion,
  locationName: string
): PreviewTarget {
  const renderer = resolveFileHandler(node.extension, node.mimeType)?.renderer;
  const retentionLabel =
    version.retentionState === 'pinned_submission'
      ? ' · 提资锁定'
      : version.retentionState === 'archived'
        ? ' · 已归档'
        : '';

  return {
    id: node.id,
    name: node.name,
    extension: node.extension,
    mimeType: node.mimeType,
    sizeBytes: version.sizeBytes,
    sourceLabel: `${locationName} · 历史版本 V${version.version}${retentionLabel}`,
    readOnly: true,
    contentUrl: getFileVersionContentUrl(node.id, version.versionId, { recordRecent: false }),
    directDownloadUrl: getFileVersionContentUrl(node.id, version.versionId, {
      download: true,
      recordRecent: false,
    }),
    allowDownload: node.capabilities.includes('download'),
    officePreviewUrl:
      renderer === 'office' || renderer === 'worksheet'
        ? getFileVersionPreviewUrl(node.id, version.versionId, 'office')
        : undefined,
    worksheetPreviewUrl:
      renderer === 'worksheet'
        ? getFileVersionPreviewUrl(node.id, version.versionId, 'worksheet')
        : undefined,
    drawingPreviewUrl:
      renderer === 'cad' && node.extension === 'dwg'
        ? getFileVersionPreviewUrl(node.id, version.versionId, 'drawing')
        : undefined,
    thumbnailKey:
      renderer === 'cad' || renderer === 'bim' ? `${node.id}:${version.versionId}` : undefined,
    resourceRefJson: JSON.stringify(
      {
        v: 1,
        resourceId: node.id,
        revision: { mode: 'pinned', versionId: version.versionId },
      },
      null,
      2
    ),
    sha256: version.sha256,
    versionId: version.versionId,
  };
}
