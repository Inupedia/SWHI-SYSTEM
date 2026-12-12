import {
  BusinessSessionStatusResponseSchema,
  RedeemLaunchTicketResponseSchema,
  type BusinessSessionStatusResponse,
  type RedeemLaunchTicketResponse,
} from '@swhi/system-contracts';
import type { AppFactoryConfig } from '../config/env.js';

export interface PublishAppInput {
  appId: string;
  manifest: unknown;
  enabled: boolean;
  userId: string;
  expectedRevision: number;
  operationId: string;
}

export interface PublishAppResult {
  revision: number;
  created: boolean;
}

export interface UnpublishAppInput {
  appId: string;
  userId: string;
  expectedRevision: number;
  operationId: string;
}

export interface PublishOperationLookup {
  found: boolean;
  operation: {
    operationId: string;
    action: 'publish' | 'unpublish';
    appId: string;
    userId: string;
    revision: number;
  } | null;
  app: {
    appId: string;
    enabled: boolean;
    revision: number;
  } | null;
}

export interface PlatformAuthClient {
  redeemLaunchTicket(ticket: string): Promise<RedeemLaunchTicketResponse | null>;
  checkBusinessSessionStatus(businessSessionId: string): Promise<BusinessSessionStatusResponse>;
  publishApp(input: PublishAppInput): Promise<PublishAppResult>;
  unpublishApp(input: UnpublishAppInput): Promise<{ revision: number }>;
  getPublishOperation?(operationId: string, appId?: string): Promise<PublishOperationLookup>;
}

export function createHttpPlatformClient(config: AppFactoryConfig): PlatformAuthClient {
  const serviceHeaders = {
    'content-type': 'application/json',
    'x-swhi-service-id': config.serviceId,
    'x-swhi-service-secret': config.serviceSecret,
  };
  const publisherHeaders = {
    'content-type': 'application/json',
    'x-swhi-service-id': config.publisherServiceId,
    'x-swhi-service-secret': config.publisherSecret,
  };

  async function parseJson<T>(
    response: Response,
    schema: { safeParse: (input: unknown) => { success: true; data: T } | { success: false } }
  ): Promise<T | null> {
    if (!response.ok) return null;
    const body = await response.json().catch(() => null);
    const parsed = schema.safeParse(body);
    return parsed.success ? parsed.data : null;
  }

  return {
    async redeemLaunchTicket(ticket: string) {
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
          signal: AbortSignal.timeout(8_000),
        }
      );
      return parseJson(res, RedeemLaunchTicketResponseSchema);
    },

    async checkBusinessSessionStatus(businessSessionId: string) {
      const res = await fetch(
        `${config.platformApiInternalUrl}/api/v1/internal/business-sessions/status`,
        {
          method: 'POST',
          headers: serviceHeaders,
          body: JSON.stringify({ businessSessionId }),
          signal: AbortSignal.timeout(8_000),
        }
      );
      if (!res.ok) throw new Error(`Platform session verification failed (${res.status})`);
      const body = await res.json();
      const parsed = BusinessSessionStatusResponseSchema.safeParse(body);
      if (!parsed.success) throw new Error('Invalid platform session status');
      return parsed.data;
    },

    async publishApp(input: PublishAppInput) {
      const res = await fetch(
        `${config.platformApiInternalUrl}/api/v1/internal/app-factory/publish`,
        {
          method: 'POST',
          headers: publisherHeaders,
          body: JSON.stringify(input),
          signal: AbortSignal.timeout(15_000),
        }
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
        throw new Error(
          `Publisher rejected publish (${res.status}${body?.error?.code ? `: ${body.error.code}` : ''})`
        );
      }
      const body = (await res.json()) as PublishAppResult;
      if (typeof body?.revision !== 'number') throw new Error('Invalid publisher response');
      return body;
    },

    async unpublishApp(input: UnpublishAppInput) {
      const res = await fetch(
        `${config.platformApiInternalUrl}/api/v1/internal/app-factory/unpublish`,
        {
          method: 'POST',
          headers: publisherHeaders,
          body: JSON.stringify(input),
          signal: AbortSignal.timeout(15_000),
        }
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
        throw new Error(
          `Publisher rejected unpublish (${res.status}${body?.error?.code ? `: ${body.error.code}` : ''})`
        );
      }
      const body = (await res.json()) as { revision: number };
      if (typeof body?.revision !== 'number') throw new Error('Invalid publisher response');
      return body;
    },

    async getPublishOperation(operationId: string, appId?: string): Promise<PublishOperationLookup> {
      const query = appId ? `?appId=${encodeURIComponent(appId)}` : '';
      const res = await fetch(
        `${config.platformApiInternalUrl}/api/v1/internal/app-factory/operations/${encodeURIComponent(operationId)}${query}`,
        {
          method: 'GET',
          headers: publisherHeaders,
          signal: AbortSignal.timeout(10_000),
        }
      );
      if (!res.ok) {
        throw new Error(`Publisher operation lookup failed (${res.status})`);
      }
      return (await res.json()) as PublishOperationLookup;
    },
  };
}
