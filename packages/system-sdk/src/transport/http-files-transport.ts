import {
  CommitBusinessFileLinksInputSchema,
  CommitBusinessFileLinksResultSchema,
  FileRefSchema,
  FilesBridgeImportOssResponseSchema,
  FilesBridgeLinksResponseSchema,
  FilesBridgeOkResponseSchema,
  FilesBridgeResolveResponseSchema,
  FilesBridgeUploadResponseSchema,
  FilesBridgeVersionsResponseSchema,
  ProjectFileCategorySchema,
  ProjectFileSpaceSchema,
  type CommitBusinessFileLinksInput,
  type CommitBusinessFileLinksResult,
  type FileAttachmentItem,
  type FileBusinessLinkSummary,
  type FileRef,
  type FileVersionSummary,
  type FilesBridgeUploadResponse,
  type FilesPickPurpose,
  type ProjectFileCategory,
  type ProjectFileSpace,
} from '@swhi/system-contracts';
import { WorkspaceSdkError } from '../errors.js';

interface SchemaParser<T> {
  parse(data: unknown): T;
}

export interface FilesHttpTransportOptions {
  /** Same-origin BFF files bridge prefix (defaults to `/api/v1/files-bridge`). */
  baseUrl?: string;
  /** Session-bound CSRF token accessor for state-changing requests. */
  getCsrfToken?: () => string | null | undefined;
  /** Custom fetch implementation for unit tests or non-browser runtimes. */
  fetchImpl?: typeof fetch;
}

export interface FilesUploadInput {
  file: Blob;
  fileName?: string;
  projectId?: string;
  projectName?: string;
  projectCode?: string;
  category?: ProjectFileCategory;
  purpose?: FilesPickPurpose;
  syncEnterpriseOss?: boolean;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

export interface FilesDownloadInput {
  ref: FileRef;
  fileName?: string;
}

export interface FilesBridgeClient {
  upload(input: FilesUploadInput): Promise<FilesBridgeUploadResponse>;
  download(input: FilesDownloadInput): Promise<string>;
  getDownloadUrl(ref: FileRef, options?: { download?: boolean }): string;
  resolve(input: { refs?: readonly FileRef[]; ossIds?: readonly string[] }): Promise<FileAttachmentItem[]>;
  getProjectSpace(projectId: string, options?: { category?: ProjectFileCategory }): Promise<ProjectFileSpace>;
  ensureProjectSpace(input: {
    projectId: string;
    projectName: string;
    projectCode?: string;
  }): Promise<ProjectFileSpace>;
  getVersions(resourceId: string): Promise<FileVersionSummary[]>;
  getLinks(resourceId: string, options?: { projectId?: string }): Promise<FileBusinessLinkSummary[]>;
  commitBusinessLinks(input: CommitBusinessFileLinksInput): Promise<CommitBusinessFileLinksResult>;
  importEnterpriseOss(input: {
    ossId: string;
    projectId?: string;
    projectName?: string;
    projectCode?: string;
    category?: ProjectFileCategory;
  }): Promise<FileAttachmentItem>;
  releaseHold(holdId: string): Promise<void>;
}

function parseApiErrorPayload(raw: unknown, status: number): WorkspaceSdkError {
  if (raw && typeof raw === 'object') {
    const errObj =
      'error' in raw && raw.error && typeof raw.error === 'object'
        ? (raw.error as Record<string, unknown>)
        : (raw as Record<string, unknown>);
    const message =
      typeof errObj.message === 'string' && errObj.message.trim()
        ? errObj.message.trim()
        : `Files bridge request failed (HTTP ${status})`;
    if (status === 401 || status === 403 || status === 423) {
      return new WorkspaceSdkError('UNAUTHORIZED', message);
    }
    if (status === 400) {
      return new WorkspaceSdkError('INVALID_ARGUMENT', message);
    }
    return new WorkspaceSdkError('INTERNAL', message);
  }
  return new WorkspaceSdkError('INTERNAL', `Files bridge request failed (HTTP ${status})`);
}

export function createFilesBridgeClient(options: FilesHttpTransportOptions = {}): FilesBridgeClient {
  const baseUrl = (options.baseUrl?.trim() || '/api/v1/files-bridge').replace(/\/+$/, '');
  const fetchFn = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));

  function buildHeaders(includeJsonContentType: boolean, mutating: boolean): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (includeJsonContentType) {
      headers['Content-Type'] = 'application/json';
    }
    if (mutating) {
      const csrf = options.getCsrfToken?.();
      if (csrf && csrf.trim()) {
        headers['X-CSRF-Token'] = csrf.trim();
      }
    }
    return headers;
  }

  async function requestJson<T>(
    path: string,
    init: { method: 'GET' | 'POST' | 'DELETE'; body?: unknown; signal?: AbortSignal },
    schema: SchemaParser<T>
  ): Promise<T> {
    const mutating = init.method !== 'GET';
    const response = await fetchFn(`${baseUrl}${path}`, {
      method: init.method,
      credentials: 'include',
      headers: buildHeaders(init.body !== undefined, mutating),
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      ...(init.signal ? { signal: init.signal } : {}),
    });
    const text = await response.text();
    let json: unknown = null;
    if (text.trim()) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    if (!response.ok) {
      throw parseApiErrorPayload(json, response.status);
    }
    return schema.parse(json);
  }

  function getDownloadUrl(ref: FileRef, dlOptions?: { download?: boolean }): string {
    const parsed = FileRefSchema.safeParse(ref);
    if (!parsed.success) {
      throw new WorkspaceSdkError('INVALID_ARGUMENT', 'Invalid FileRef for download URL');
    }
    const params = new URLSearchParams();
    if (parsed.data.revision.mode === 'pinned') {
      params.set('versionId', parsed.data.revision.versionId);
    }
    if (dlOptions?.download !== false) {
      params.set('download', '1');
    }
    const qs = params.toString();
    return `${baseUrl}/files/${encodeURIComponent(parsed.data.resourceId)}/content${qs ? `?${qs}` : ''}`;
  }

  return {
    async upload(input: FilesUploadInput): Promise<FilesBridgeUploadResponse> {
      if (!(input.file instanceof Blob)) {
        throw new WorkspaceSdkError('INVALID_ARGUMENT', 'upload requires a File or Blob instance');
      }
      if (input.category !== undefined && !ProjectFileCategorySchema.safeParse(input.category).success) {
        throw new WorkspaceSdkError('INVALID_ARGUMENT', 'Invalid project file category');
      }
      const resolvedName =
        input.fileName?.trim() ||
        (typeof File !== 'undefined' && input.file instanceof File && input.file.name.trim()
          ? input.file.name.trim()
          : 'attachment.bin');

      const uploadParams = new URLSearchParams();
      if (input.projectId?.trim()) uploadParams.set('projectId', input.projectId.trim());
      if (input.projectName?.trim()) uploadParams.set('projectName', input.projectName.trim());
      if (input.projectCode?.trim()) uploadParams.set('projectCode', input.projectCode.trim());
      if (input.category) uploadParams.set('category', input.category);
      if (input.purpose) uploadParams.set('purpose', input.purpose);
      if (input.syncEnterpriseOss !== undefined) {
        uploadParams.set('syncEnterpriseOss', input.syncEnterpriseOss ? '1' : '0');
      }
      uploadParams.set('fileName', resolvedName);
      const uploadQs = uploadParams.toString();
      const uploadUrl = `${baseUrl}/upload${uploadQs ? `?${uploadQs}` : ''}`;

      const form = new FormData();
      form.set('file', input.file, resolvedName);

      // Use XHR in browser when progress callback is supplied and no custom fetchImpl overrides transport
      if (
        input.onProgress &&
        !options.fetchImpl &&
        typeof XMLHttpRequest !== 'undefined'
      ) {
        return new Promise<FilesBridgeUploadResponse>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('POST', uploadUrl, true);
          xhr.withCredentials = true;
          xhr.setRequestHeader('Accept', 'application/json');
          const csrf = options.getCsrfToken?.();
          if (csrf && csrf.trim()) {
            xhr.setRequestHeader('X-CSRF-Token', csrf.trim());
          }
          const onAbort = () => {
            xhr.abort();
            reject(new WorkspaceSdkError('TIMEOUT', 'File upload aborted'));
          };
          if (input.signal) {
            if (input.signal.aborted) {
              onAbort();
              return;
            }
            input.signal.addEventListener('abort', onAbort, { once: true });
          }
          xhr.upload.onprogress = (evt) => {
            if (evt.lengthComputable && evt.total > 0) {
              input.onProgress?.(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
            }
          };
          xhr.onerror = () => {
            input.signal?.removeEventListener('abort', onAbort);
            reject(new WorkspaceSdkError('INTERNAL', 'Network error during file upload'));
          };
          xhr.onload = () => {
            input.signal?.removeEventListener('abort', onAbort);
            let parsedJson: unknown = null;
            try {
              parsedJson = xhr.responseText ? JSON.parse(xhr.responseText) : null;
            } catch {
              parsedJson = null;
            }
            if (xhr.status < 200 || xhr.status >= 300) {
              reject(parseApiErrorPayload(parsedJson, xhr.status));
              return;
            }
            try {
              input.onProgress?.(100);
              resolve(FilesBridgeUploadResponseSchema.parse(parsedJson));
            } catch (err) {
              reject(
                new WorkspaceSdkError(
                  'INTERNAL',
                  err instanceof Error ? err.message : 'Invalid upload response schema'
                )
              );
            }
          };
          xhr.send(form);
        });
      }

      const headers = buildHeaders(false, true);
      const res = await fetchFn(uploadUrl, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: form,
        ...(input.signal ? { signal: input.signal } : {}),
      });
      const text = await res.text();
      let json: unknown = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      if (!res.ok) {
        throw parseApiErrorPayload(json, res.status);
      }
      input.onProgress?.(100);
      return FilesBridgeUploadResponseSchema.parse(json);
    },

    getDownloadUrl,

    async download(input: FilesDownloadInput): Promise<string> {
      const url = getDownloadUrl(input.ref, { download: true });
      if (typeof document !== 'undefined' && document.body) {
        const anchor = document.createElement('a');
        anchor.href = url;
        if (input.fileName?.trim()) {
          anchor.download = input.fileName.trim();
        }
        anchor.rel = 'noopener noreferrer';
        anchor.style.display = 'none';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      }
      return url;
    },

    async resolve(input): Promise<FileAttachmentItem[]> {
      const refs = (input.refs ?? []).map((ref) => FileRefSchema.parse(ref));
      const ossIds = (input.ossIds ?? []).map((id) => id.trim()).filter(Boolean);
      if (refs.length === 0 && ossIds.length === 0) return [];
      const res = await requestJson(
        '/resolve',
        { method: 'POST', body: { refs, ossIds } },
        FilesBridgeResolveResponseSchema
      );
      return res.items;
    },

    async getProjectSpace(projectId, spaceOptions): Promise<ProjectFileSpace> {
      const trimmed = projectId.trim();
      if (!trimmed) {
        throw new WorkspaceSdkError('INVALID_ARGUMENT', 'projectId is required');
      }
      const qs = spaceOptions?.category
        ? `?category=${encodeURIComponent(spaceOptions.category)}`
        : '';
      return requestJson(
        `/project-spaces/${encodeURIComponent(trimmed)}${qs}`,
        { method: 'GET' },
        ProjectFileSpaceSchema
      );
    },

    async ensureProjectSpace(input): Promise<ProjectFileSpace> {
      const projectId = input.projectId.trim();
      const projectName = input.projectName.trim();
      if (!projectId || !projectName) {
        throw new WorkspaceSdkError('INVALID_ARGUMENT', 'projectId and projectName are required');
      }
      return requestJson(
        '/project-spaces/ensure',
        {
          method: 'POST',
          body: {
            projectId,
            projectName,
            ...(input.projectCode?.trim() ? { projectCode: input.projectCode.trim() } : {}),
          },
        },
        ProjectFileSpaceSchema
      );
    },

    async getVersions(resourceId): Promise<FileVersionSummary[]> {
      const trimmed = resourceId.trim();
      if (!trimmed) {
        throw new WorkspaceSdkError('INVALID_ARGUMENT', 'resourceId is required');
      }
      const res = await requestJson(
        `/files/${encodeURIComponent(trimmed)}/versions`,
        { method: 'GET' },
        FilesBridgeVersionsResponseSchema
      );
      return res.versions;
    },

    async getLinks(resourceId, linkOptions): Promise<FileBusinessLinkSummary[]> {
      const trimmed = resourceId.trim();
      if (!trimmed) {
        throw new WorkspaceSdkError('INVALID_ARGUMENT', 'resourceId is required');
      }
      const qs = linkOptions?.projectId?.trim()
        ? `?projectId=${encodeURIComponent(linkOptions.projectId.trim())}`
        : '';
      const res = await requestJson(
        `/files/${encodeURIComponent(trimmed)}/links${qs}`,
        { method: 'GET' },
        FilesBridgeLinksResponseSchema
      );
      return res.links;
    },

    async commitBusinessLinks(rawInput): Promise<CommitBusinessFileLinksResult> {
      const parsed = CommitBusinessFileLinksInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        throw new WorkspaceSdkError(
          'INVALID_ARGUMENT',
          parsed.error.issues[0]?.message ?? 'Invalid commitBusinessLinks payload'
        );
      }
      return requestJson(
        '/commit-links',
        { method: 'POST', body: parsed.data },
        CommitBusinessFileLinksResultSchema
      );
    },

    async importEnterpriseOss(input): Promise<FileAttachmentItem> {
      const ossId = input.ossId.trim();
      if (!ossId) {
        throw new WorkspaceSdkError('INVALID_ARGUMENT', 'ossId is required');
      }
      const res = await requestJson(
        '/import-oss',
        {
          method: 'POST',
          body: {
            ossId,
            ...(input.projectId?.trim() ? { projectId: input.projectId.trim() } : {}),
            ...(input.projectName?.trim() ? { projectName: input.projectName.trim() } : {}),
            ...(input.projectCode?.trim() ? { projectCode: input.projectCode.trim() } : {}),
            ...(input.category ? { category: input.category } : {}),
          },
        },
        FilesBridgeImportOssResponseSchema
      );
      return res.item;
    },

    async releaseHold(holdId: string): Promise<void> {
      const trimmed = holdId.trim();
      if (!trimmed) return;
      await requestJson(
        `/holds/${encodeURIComponent(trimmed)}/release`,
        { method: 'POST', body: {} },
        FilesBridgeOkResponseSchema
      );
    },
  };
}
