import {
  BusinessSessionStatusResponseSchema,
  RedeemLaunchTicketResponseSchema,
  type BusinessSessionStatusResponse,
  type RedeemLaunchTicketResponse,
} from '@swhi/system-contracts';
import type { FileApiConfig } from '../config/env.js';

export type RedeemedTicketPayload = RedeemLaunchTicketResponse;
export type BusinessSessionStatusResult = BusinessSessionStatusResponse;

export interface PlatformAuthClient {
  redeemLaunchTicket(ticket: string): Promise<RedeemedTicketPayload | null>;
  checkBusinessSessionStatus(businessSessionId: string): Promise<BusinessSessionStatusResult>;
}

export function createHttpPlatformAuthClient(config: FileApiConfig): PlatformAuthClient {
  const serviceHeaders = {
    'content-type': 'application/json',
    'x-swhi-service-id': config.serviceId,
    'x-swhi-service-secret': config.serviceSecret,
  };

  return {
    async redeemLaunchTicket(ticket: string): Promise<RedeemedTicketPayload | null> {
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
      const body = await res.json();
      const parsed = RedeemLaunchTicketResponseSchema.safeParse(body);
      return parsed.success ? parsed.data : null;
    },

    async checkBusinessSessionStatus(
      businessSessionId: string
    ): Promise<BusinessSessionStatusResult> {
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
      const body = await res.json();
      const parsed = BusinessSessionStatusResponseSchema.safeParse(body);
      if (!parsed.success) throw new Error('Invalid platform session status');
      return parsed.data;
    },
  };
}
