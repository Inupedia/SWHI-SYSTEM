import {
  BusinessResourceSearchQuerySchema,
  BusinessResourceSearchResultSchema,
  CollaborationTaskItemResponseSchema,
  CollaborationTasksListResponseSchema,
  CreateCollaborationTaskInputSchema,
  CreateResourceRelationInputSchema,
  ResolveBusinessResourcesInputSchema,
  ResolveBusinessResourcesResponseSchema,
  ResourceRelationItemResponseSchema,
  ResourceRelationsListResponseSchema,
  UpdateCollaborationTaskInputSchema,
  type BusinessResourceRef,
  type BusinessResourceSearchQuery,
  type BusinessResourceSearchResult,
  type CollaborationTask,
  type CreateCollaborationTaskInput,
  type CreateResourceRelationInput,
  type ResolvedBusinessResource,
  type ResourceRelation,
  type UpdateCollaborationTaskInput,
} from '@swhi/system-contracts';
import { WorkspaceSdkError } from '../errors.js';

interface SchemaParser<T> {
  parse(data: unknown): T;
}

export interface CollaborationHttpTransportOptions {
  /** Base path for Collaboration API (default `/api/v1/collaboration`). */
  baseUrl?: string;
  getCsrfToken?: () => string | null | undefined;
  fetchImpl?: typeof fetch;
}

export interface CollaborationSdk {
  searchResources(query: Partial<BusinessResourceSearchQuery>): Promise<BusinessResourceSearchResult>;
  resolveResources(refs: readonly BusinessResourceRef[]): Promise<ResolvedBusinessResource[]>;
  listRelations(filter?: {
    resourceId?: string;
    resourceType?: string;
    projectId?: string;
  }): Promise<ResourceRelation[]>;
  createRelation(input: CreateResourceRelationInput): Promise<ResourceRelation>;
  deleteRelation(relationId: string): Promise<void>;
  listTasks(filter?: {
    projectId?: string;
    status?: string;
    assigneeUserId?: string;
  }): Promise<CollaborationTask[]>;
  createTask(input: CreateCollaborationTaskInput): Promise<CollaborationTask>;
  updateTask(taskId: string, input: UpdateCollaborationTaskInput): Promise<CollaborationTask>;
}

export function createCollaborationClient(
  options: CollaborationHttpTransportOptions = {}
): CollaborationSdk {
  const baseUrl = (options.baseUrl ?? '/api/v1/collaboration').replace(/\/+$/, '');
  const fetchFn = options.fetchImpl ?? globalThis.fetch.bind(globalThis);

  async function requestJson<T>(
    path: string,
    init: { method: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown },
    schema?: SchemaParser<T>
  ): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    if (init.method !== 'GET') {
      const csrf = options.getCsrfToken?.();
      if (csrf) headers['x-csrf-token'] = csrf;
    }

    const res = await fetchFn(`${baseUrl}${path}`, {
      method: init.method,
      credentials: 'include',
      headers,
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });

    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      const errObj =
        parsed && typeof parsed === 'object' && 'error' in parsed && parsed.error && typeof parsed.error === 'object'
          ? (parsed.error as Record<string, unknown>)
          : null;
      throw new WorkspaceSdkError(
        'INTERNAL',
        typeof errObj?.message === 'string'
          ? errObj.message
          : `Collaboration API failed with HTTP ${res.status}`
      );
    }

    if (!schema) return undefined as T;
    return schema.parse(parsed);
  }

  return {
    async searchResources(rawQuery) {
      const parsed = BusinessResourceSearchQuerySchema.safeParse(rawQuery);
      if (!parsed.success) {
        throw new WorkspaceSdkError(
          'INVALID_ARGUMENT',
          parsed.error.issues[0]?.message ?? 'Invalid resource search query'
        );
      }
      return requestJson(
        '/resources/search',
        { method: 'POST', body: parsed.data },
        BusinessResourceSearchResultSchema
      );
    },

    async resolveResources(refs) {
      const parsed = ResolveBusinessResourcesInputSchema.safeParse({ refs: [...refs] });
      if (!parsed.success) {
        throw new WorkspaceSdkError(
          'INVALID_ARGUMENT',
          parsed.error.issues[0]?.message ?? 'Invalid resolve refs'
        );
      }
      const res = await requestJson(
        '/resources/resolve',
        { method: 'POST', body: parsed.data },
        ResolveBusinessResourcesResponseSchema
      );
      return res.items;
    },

    async listRelations(filter = {}) {
      const qs = new URLSearchParams();
      if (filter.resourceId) qs.set('resourceId', filter.resourceId);
      if (filter.resourceType) qs.set('resourceType', filter.resourceType);
      if (filter.projectId) qs.set('projectId', filter.projectId);
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      const res = await requestJson(`/relations${suffix}`, { method: 'GET' }, ResourceRelationsListResponseSchema);
      return res.items;
    },

    async createRelation(rawInput) {
      const parsed = CreateResourceRelationInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        throw new WorkspaceSdkError(
          'INVALID_ARGUMENT',
          parsed.error.issues[0]?.message ?? 'Invalid resource relation input'
        );
      }
      const res = await requestJson('/relations', { method: 'POST', body: parsed.data }, ResourceRelationItemResponseSchema);
      return res.item;
    },

    async deleteRelation(relationId: string) {
      await requestJson(`/relations/${encodeURIComponent(relationId)}`, { method: 'DELETE' });
    },

    async listTasks(filter = {}) {
      const qs = new URLSearchParams();
      if (filter.projectId) qs.set('projectId', filter.projectId);
      if (filter.status) qs.set('status', filter.status);
      if (filter.assigneeUserId) qs.set('assigneeUserId', filter.assigneeUserId);
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      const res = await requestJson(`/tasks${suffix}`, { method: 'GET' }, CollaborationTasksListResponseSchema);
      return res.items;
    },

    async createTask(rawInput) {
      const parsed = CreateCollaborationTaskInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        throw new WorkspaceSdkError(
          'INVALID_ARGUMENT',
          parsed.error.issues[0]?.message ?? 'Invalid task input'
        );
      }
      const res = await requestJson('/tasks', { method: 'POST', body: parsed.data }, CollaborationTaskItemResponseSchema);
      return res.item;
    },

    async updateTask(taskId: string, rawInput) {
      const parsed = UpdateCollaborationTaskInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        throw new WorkspaceSdkError(
          'INVALID_ARGUMENT',
          parsed.error.issues[0]?.message ?? 'Invalid task update input'
        );
      }
      const res = await requestJson(
        `/tasks/${encodeURIComponent(taskId)}`,
        { method: 'PATCH', body: parsed.data },
        CollaborationTaskItemResponseSchema
      );
      return res.item;
    },
  };
}
