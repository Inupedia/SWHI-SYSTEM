import {
  BusinessResourceSearchResultSchema,
  CollaborationTaskItemResponseSchema,
  ResolveBusinessResourcesResponseSchema,
  type BusinessResourceRef,
  type BusinessResourceSearchQuery,
  type BusinessResourceSearchResult,
  type BusinessSessionStatusResponse,
  type CollaborationTask,
  type CreateCollaborationTaskInput,
  type RedeemLaunchTicketResponse,
  type ResolvedBusinessResource,
  type UpdateCollaborationTaskInput,
} from '@swhi/system-contracts';
import {
  createBasePlatformAuthClient,
  createServiceAuthHeaders,
  type BasePlatformAuthClient,
} from '@swhi/service-kit';
import type { MessageApiConfig } from '../config/env.js';

export interface VerifiedActorContext {
  userId: string;
  login: string;
  roles: string[];
}

export interface PlatformAuthClient extends BasePlatformAuthClient {
  redeemLaunchTicket(ticket: string): Promise<RedeemLaunchTicketResponse | null>;
  checkBusinessSessionStatus(businessSessionId: string): Promise<BusinessSessionStatusResponse>;
  searchCollaborationResources?(
    actor: VerifiedActorContext,
    query: BusinessResourceSearchQuery
  ): Promise<BusinessResourceSearchResult>;
  resolveCollaborationResources?(
    actor: VerifiedActorContext,
    refs: readonly BusinessResourceRef[],
    options?: { authorizedTaskIds?: readonly string[] }
  ): Promise<ResolvedBusinessResource[]>;
  createCollaborationTask?(
    actor: VerifiedActorContext,
    input: CreateCollaborationTaskInput & {
      operationId?: string;
      participantUserIds?: readonly string[];
    }
  ): Promise<CollaborationTask>;
  getCollaborationTask?(
    actor: VerifiedActorContext,
    taskId: string,
    options?: { authorizedTaskIds?: readonly string[] }
  ): Promise<{ item: CollaborationTask; creatorDisplayName: string | null } | null>;
  updateCollaborationTask?(
    actor: VerifiedActorContext,
    taskId: string,
    patch: UpdateCollaborationTaskInput,
    options?: { authorizedTaskIds?: readonly string[] }
  ): Promise<{
    item: CollaborationTask;
    previousStatus: CollaborationTask['status'];
    creatorDisplayName: string | null;
  } | null>;
  deliverNotifications?(input: {
    recipientUserIds: string[];
    title: string;
    body: string;
    route?: string;
    actionLabel?: string;
  }): Promise<{ deliveredCount: number }>;
}

export function createHttpPlatformAuthClient(config: MessageApiConfig): PlatformAuthClient {
  const baseClient = createBasePlatformAuthClient(config);
  const serviceHeaders = createServiceAuthHeaders(config.serviceId, config.serviceSecret);

  return {
    ...baseClient,

    async searchCollaborationResources(actor, query) {
      const res = await fetch(
        `${config.platformApiInternalUrl}/api/v1/internal/collaboration/resources/search`,
        {
          method: 'POST',
          headers: serviceHeaders,
          body: JSON.stringify({ actor, query }),
          signal: AbortSignal.timeout(5_000),
        }
      );
      if (!res.ok) {
        throw new Error(`Collaboration search failed (HTTP ${res.status})`);
      }
      return BusinessResourceSearchResultSchema.parse(await res.json());
    },

    async resolveCollaborationResources(actor, refs, options) {
      const res = await fetch(
        `${config.platformApiInternalUrl}/api/v1/internal/collaboration/resources/resolve`,
        {
          method: 'POST',
          headers: serviceHeaders,
          body: JSON.stringify({
            actor,
            refs,
            ...(options?.authorizedTaskIds?.length
              ? { authorizedTaskIds: options.authorizedTaskIds }
              : {}),
          }),
          signal: AbortSignal.timeout(5_000),
        }
      );
      if (!res.ok) {
        throw new Error(`Collaboration resolve failed (HTTP ${res.status})`);
      }
      return ResolveBusinessResourcesResponseSchema.parse(await res.json()).items;
    },

    async createCollaborationTask(actor, input) {
      const res = await fetch(
        `${config.platformApiInternalUrl}/api/v1/internal/collaboration/tasks`,
        {
          method: 'POST',
          headers: serviceHeaders,
          body: JSON.stringify({ actor, task: input }),
          signal: AbortSignal.timeout(8_000),
        }
      );
      if (!res.ok) {
        throw new Error(`Collaboration task creation failed (HTTP ${res.status})`);
      }
      return CollaborationTaskItemResponseSchema.parse(await res.json()).item;
    },

    async getCollaborationTask(actor, taskId, options) {
      const res = await fetch(
        `${config.platformApiInternalUrl}/api/v1/internal/collaboration/tasks/get`,
        {
          method: 'POST',
          headers: serviceHeaders,
          body: JSON.stringify({
            actor,
            taskId,
            ...(options?.authorizedTaskIds?.length
              ? { authorizedTaskIds: options.authorizedTaskIds }
              : {}),
          }),
          signal: AbortSignal.timeout(5_000),
        }
      );
      if (res.status === 404) return null;
      if (!res.ok) {
        throw new Error(`Collaboration task fetch failed (HTTP ${res.status})`);
      }
      const raw = (await res.json()) as { item: unknown; creatorDisplayName?: string | null };
      const parsed = CollaborationTaskItemResponseSchema.parse({ item: raw.item });
      return { item: parsed.item, creatorDisplayName: raw.creatorDisplayName ?? null };
    },

    async updateCollaborationTask(actor, taskId, patch, options) {
      const res = await fetch(
        `${config.platformApiInternalUrl}/api/v1/internal/collaboration/tasks/update`,
        {
          method: 'POST',
          headers: serviceHeaders,
          body: JSON.stringify({
            actor,
            taskId,
            patch,
            ...(options?.authorizedTaskIds?.length
              ? { authorizedTaskIds: options.authorizedTaskIds }
              : {}),
          }),
          signal: AbortSignal.timeout(8_000),
        }
      );
      if (res.status === 404) return null;
      if (!res.ok) {
        throw new Error(`Collaboration task update failed (HTTP ${res.status})`);
      }
      const raw = (await res.json()) as {
        item: unknown;
        previousStatus?: CollaborationTask['status'];
        creatorDisplayName?: string | null;
      };
      const parsed = CollaborationTaskItemResponseSchema.parse({ item: raw.item });
      return {
        item: parsed.item,
        previousStatus: raw.previousStatus ?? parsed.item.status,
        creatorDisplayName: raw.creatorDisplayName ?? null,
      };
    },

    async deliverNotifications(input) {
      const res = await fetch(
        `${config.platformApiInternalUrl}/api/v1/internal/notifications/deliver`,
        {
          method: 'POST',
          headers: serviceHeaders,
          body: JSON.stringify(input),
          signal: AbortSignal.timeout(5_000),
        }
      );
      if (!res.ok) {
        throw new Error(`Notification delivery failed (HTTP ${res.status})`);
      }
      const data = (await res.json()) as { deliveredCount?: number };
      return { deliveredCount: Number(data.deliveredCount ?? 0) };
    },
  };
}
