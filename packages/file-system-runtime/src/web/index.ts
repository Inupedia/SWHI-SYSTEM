import {
  WEB_FS_CAPABILITIES,
  createFsUuid,
  type FsEntry,
  type FsRuntimePorts,
  type OpTask,
} from '@swhi/file-system-contracts';

export class NotSupportedError extends Error {
  readonly code = 'NOT_SUPPORTED' as const;
  constructor(action: string) {
    super(`${action} is not supported on web runtime`);
    this.name = 'NotSupportedError';
  }
}

export type WebFsRuntimePorts = FsRuntimePorts & {
  trash: {
    list(): Promise<FsEntry[]>;
    trash(ids: readonly string[]): Promise<{ trashed: string[]; missing: string[] }>;
    restore(ids: readonly string[]): Promise<{ restored: string[]; missing: string[] }>;
    purge(ids: readonly string[]): Promise<{ purged: string[]; missing: string[] }>;
  };
  uploads: {
    create(input: {
      name: string;
      sizeBytes?: number;
      mimeType?: string;
      locationKey?: string;
      parentId?: string | null;
      confirmed: true;
    }): Promise<{ task: OpTask; entry: FsEntry }>;
  };
  nodes: {
    rename(id: string, name: string): Promise<{ entry: FsEntry }>;
  };
  clipboard: {
    paste(input: {
      ids: readonly string[];
      locationKey: string;
      parentId: string | null;
      mode: 'copy' | 'cut';
    }): Promise<{ created: FsEntry[]; missing: string[] }>;
  };
};

export function createWebRuntimePorts(options: { apiBaseUrl: string }): WebFsRuntimePorts {
  const configured = options.apiBaseUrl.replace(/\/$/, '');

  /** Same-origin relative base (Vite proxy) or absolute facade origin. */
  const resolveOrigin = (): string => {
    if (configured) return configured;
    if (typeof window !== 'undefined' && window.location?.origin) return window.location.origin;
    return 'http://127.0.0.1';
  };

  const apiPath = (path: string): URL =>
    new URL(path.startsWith('/') ? path : `/${path}`, `${resolveOrigin()}/`);

  const postJson = async <T>(path: string, body: unknown): Promise<T> => {
    const res = await fetch(apiPath(path), {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`${path} failed: ${res.status} ${text}`);
    }
    return (await res.json()) as T;
  };

  const trashApi = {
    async list() {
      const url = apiPath('/api/v1/nodes');
      url.searchParams.set('view', 'trash');
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) throw new Error(`list trash failed: ${res.status}`);
      const body = (await res.json()) as { entries: FsEntry[] };
      return body.entries;
    },
    trash(ids: readonly string[]) {
      return postJson<{ trashed: string[]; missing: string[] }>('/api/v1/trash', { ids });
    },
    restore(ids: readonly string[]) {
      return postJson<{ restored: string[]; missing: string[] }>('/api/v1/trash/restore', { ids });
    },
    purge(ids: readonly string[]) {
      return postJson<{ purged: string[]; missing: string[] }>('/api/v1/trash/purge', { ids });
    },
  };

  const uploadsApi = {
    async create(input: {
      name: string;
      sizeBytes?: number;
      mimeType?: string;
      locationKey?: string;
      parentId?: string | null;
      confirmed: true;
    }) {
      return postJson<{ task: OpTask; entry: FsEntry }>('/api/v1/uploads', input);
    },
  };

  return {
    async getCapabilities() {
      return WEB_FS_CAPABILITIES;
    },
    provider: {
      async listSpaces() {
        const res = await fetch(apiPath('/api/v1/spaces'), { credentials: 'include' });
        if (!res.ok) throw new Error(`listSpaces failed: ${res.status}`);
        return (await res.json()) as unknown[];
      },
      async listDir(locationKey, parentId, generation) {
        const url = apiPath('/api/v1/nodes');
        url.searchParams.set('locationKey', locationKey);
        if (parentId) url.searchParams.set('parentId', parentId);
        url.searchParams.set('generation', String(generation));
        const res = await fetch(url, { credentials: 'include' });
        if (!res.ok) throw new Error(`listDir failed: ${res.status}`);
        return (await res.json()) as {
          entries: FsEntry[];
          complete: boolean;
          cached?: boolean;
        };
      },
    },
    search: {
      async search(query) {
        const res = await fetch(apiPath('/api/v1/search'), {
          method: 'POST',
          credentials: 'include',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(query),
        });
        if (!res.ok) throw new Error(`search failed: ${res.status}`);
        return (await res.json()) as FsEntry[];
      },
    },
    watcher: {
      async subscribe(_cursor, _onEvent) {
        return () => undefined;
      },
    },
    operations: {
      async enqueue(task) {
        const created: OpTask = {
          id: task.id ?? createFsUuid(),
          kind: task.kind,
          weight: task.weight ?? 'Light',
          status: 'queued',
          progress: 0,
          errorCode: task.errorCode,
          conflictDecision: task.conflictDecision,
        };
        return created;
      },
      async cancel(_taskId) {
        /* stub */
      },
    },
    preview: {
      async openEnterprise(resourceId) {
        return { url: apiPath(`/api/v1/nodes/${encodeURIComponent(resourceId)}/content`).toString() };
      },
    },
    shell: {
      async openWithNativeApp() {
        throw new NotSupportedError('openWithNativeApp');
      },
      async revealInOs() {
        throw new NotSupportedError('revealInOs');
      },
    },
    trash: trashApi,
    uploads: uploadsApi,
    nodes: {
      rename(id, name) {
        return postJson<{ entry: FsEntry }>('/api/v1/nodes/rename', { id, name });
      },
    },
    clipboard: {
      paste(input) {
        return postJson<{ created: FsEntry[]; missing: string[] }>('/api/v1/clipboard/paste', input);
      },
    },
  };
}
