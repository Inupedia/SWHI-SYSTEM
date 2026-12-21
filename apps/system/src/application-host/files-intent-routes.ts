import {
  FileRefSchema,
  ProjectFileCategorySchema,
  SafeRelativeRouteSchema,
  type FileRef,
  type FilesPickPurpose,
  type ProjectFileCategory,
  type RpcErrorCode,
} from '@swhi/system-contracts';

export type FilesReferenceActionMode = 'open' | 'preview' | 'reveal';

export class FilesIntentError extends Error {
  readonly code: RpcErrorCode;

  constructor(code: RpcErrorCode, message: string) {
    super(message);
    this.name = 'FilesIntentError';
    this.code = code;
  }
}

function assertSafeRelativeRoute(route: string, contextLabel: string): string {
  const checked = SafeRelativeRouteSchema.safeParse(route);
  if (!checked.success) {
    throw new FilesIntentError(
      'INVALID_ARGUMENT',
      `${contextLabel} route is invalid or exceeds maximum allowed length`
    );
  }
  return checked.data;
}

export function buildFilesPickerRoute(input: {
  intentSessionId: string;
  purpose: FilesPickPurpose;
  multiple: boolean;
  accept?: readonly string[];
  projectId?: string;
  category?: ProjectFileCategory;
}): string {
  const params = new URLSearchParams();
  params.set('mode', 'picker');
  params.set('intentSessionId', input.intentSessionId);
  params.set('purpose', input.purpose);
  params.set('multiple', input.multiple ? '1' : '0');

  if (input.accept && input.accept.length > 0) {
    const cleaned = input.accept
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
    if (cleaned.some((entry) => /[\r\n\0,]/.test(entry))) {
      throw new FilesIntentError('INVALID_ARGUMENT', 'Invalid accept filter entry');
    }
    if (cleaned.length > 0) {
      params.set('accept', cleaned.join(','));
    }
  }

  if (input.projectId) {
    const trimmedProjectId = input.projectId.trim();
    if (trimmedProjectId.length > 0) {
      params.set('projectId', trimmedProjectId);
    }
  }

  if (input.category && ProjectFileCategorySchema.safeParse(input.category).success) {
    params.set('category', input.category);
  }

  return assertSafeRelativeRoute(`/?${params.toString()}`, 'Files picker');
}

export function buildFilesIntentCancelRoute(intentSessionId: string, reason?: string): string {
  const params = new URLSearchParams();
  params.set('mode', 'picker-cancel');
  params.set('intentSessionId', intentSessionId);
  if (reason && reason.trim().length > 0) {
    params.set('reason', reason.trim().slice(0, 64));
  }
  return assertSafeRelativeRoute(`/?${params.toString()}`, 'Files picker cancel');
}

export function buildFilesActionRoute(mode: FilesReferenceActionMode, ref: FileRef): string {
  const checked = FileRefSchema.safeParse(ref);
  if (!checked.success) {
    throw new FilesIntentError('INVALID_ARGUMENT', 'Invalid FileRef payload');
  }
  const params = new URLSearchParams();
  params.set('mode', mode);
  params.set('resourceId', checked.data.resourceId);
  params.set('revisionMode', checked.data.revision.mode);
  if (checked.data.revision.mode === 'pinned') {
    params.set('versionId', checked.data.revision.versionId);
  }
  return assertSafeRelativeRoute(`/?${params.toString()}`, `Files ${mode}`);
}
