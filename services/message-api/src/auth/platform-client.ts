import {
  BusinessResourceSearchResultSchema,
  BusinessSessionStatusResponseSchema,
  CollaborationTaskItemResponseSchema,
  RedeemLaunchTicketResponseSchema,
  ResolveBusinessResourcesResponseSchema,
  type BusinessResourceRef,
  type BusinessResourceSearchQuery,
  type BusinessResourceSearchResult,
  type BusinessSessionStatusResponse,
  type CollaborationTask,
  type CreateCollaborationTaskInput,
  type RedeemLaunchTicketResponse,
  type ResolvedBusinessResource,
} from '@swhi/system-contracts';
import type { MessageApiConfig } from '../config/env.js';

export interface VerifiedActorContext {
  userId: string;
  login: string;
  roles: string[];
}

export interface PlatformAuthClient {
  redeemLaunchTicket(ticket: string): Promise<RedeemLaunchTicketResponse | null>;
  checkBusinessSessionStatus(businessSessionId: string): Promise<BusinessSessionStatusResponse>;
  searchCollaborationResources?(
    actor: VerifiedActorContext,
    query: BusinessResourceSearchQuery
  ): Promise<BusinessResourceSearchResult>;
  resolveCollaborationResources?(
    actor: VerifiedActorContext,
    refs: readonly BusinessResourceRef[]
  ): Promise<ResolvedBusinessResource[]>;
  createCollaborationTask?(
    actor: VerifiedActorContext,
    input: CreateCollaborationTaskInput & { operationId?: string }
  ): Promise<CollaborationTask>;
}

export function createHttpPlatformAuthClient(config: MessageApiConfig): PlatformAuthClient {
  const serviceHeaders = {
    'content-type': 'application/json',
    'x-swhi-service-id': config.serviceId,
    'x-swhi-service-secret': config.serviceSecret,
  };

  return {
    async redeemLaunchTicket(ticket: string): Promise<RedeemLaunchTicketResponse | null> {
      const res = await fetch(
        `${config.platformApiInternalUrl}/api/v1/internal/launch-tickets/redeem`,
        {
          method: 'POST',
          headers: serviceHeaders,
          body: JSON.stringify({
            ticket,
            appId: config.appId,
            audienceOrigin: config.audienceOrigin,
          }),
          signal: AbortSignal.timeout(5_000),
        }
      );
      if (!res.ok) return null;
      const parsed = RedeemLaunchTicketResponseSchema.safeParse(await res.json());
      return parsed.success ? parsed.data : null;
    },

    async checkBusinessSessionStatus(
      businessSessionId: string
    ): Promise<BusinessSessionStatusResponse> {
      const res = await fetch(
        `${config.platformApiInternalUrl}/api/v1/internal/business-sessions/status`,
        {
          method: 'POST',
          headers: serviceHeaders,
          body: JSON.stringify({ businessSessionId }),
          signal: AbortSignal.timeout(5_000),
        }
      );
      if (!res.ok) {
        throw new Error(`Platform session verification failed (${res.status})`);
      }
      const parsed = BusinessSessionStatusResponseSchema.safeParse(await res.json());
      if (!parsed.success) throw new Error('Invalid platform session status');
      return parsed.data;
    },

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

    async resolveCollaborationResources(actor, refs) {
      const res = await fetch(
        `${config.platformApiInternalUrl}/api/v1/internal/collaboration/resources/resolve`,
        {
          method: 'POST',
          headers: serviceHeaders,
          body: JSON.stringify({ actor, refs }),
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
  };
}
