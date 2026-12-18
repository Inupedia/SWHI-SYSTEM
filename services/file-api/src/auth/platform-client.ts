import {
  BusinessSessionStatusResponseSchema,
  BusinessSessionUpstreamTokenResponseSchema,
  RedeemLaunchTicketResponseSchema,
  type BusinessSessionStatusResponse,
  type RedeemLaunchTicketResponse,
} from '@swhi/system-contracts';
import type { FileApiConfig } from '../config/env.js';

export type RedeemedTicketPayload = RedeemLaunchTicketResponse;
export type BusinessSessionStatusResult = BusinessSessionStatusResponse;

export type UpstreamTokenResult =
  | { ok: true; accessToken: string; expiresAt: string; enterpriseRealm: string }
  | { ok: false; statusCode: number; code: string };

export interface PlatformAuthClient {
  redeemLaunchTicket(ticket: string): Promise<RedeemedTicketPayload | null>;
  checkBusinessSessionStatus(businessSessionId: string): Promise<BusinessSessionStatusResult>;
  getBusinessSessionUpstreamToken?(businessSessionId: string): Promise<UpstreamTokenResult>;
  getUserUpstreamToken?(userId: string): Promise<UpstreamTokenResult>;
}

async function parseUpstreamTokenResponse(res: Response): Promise<UpstreamTokenResult> {
  if (!res.ok) {
    let code = 'UPSTREAM_TOKEN_UNAVAILABLE';
    try {
      const body = (await res.json()) as { error?: { code?: string } };
      if (typeof body?.error?.code === 'string') code = body.error.code;
    } catch {
      // ignore non-json error body
    }
    return { ok: false, statusCode: res.status, code };
  }
  const parsed = BusinessSessionUpstreamTokenResponseSchema.safeParse(await res.json());
  if (!parsed.success) {
    return { ok: false, statusCode: 503, code: 'INVALID_UPSTREAM_TOKEN_PAYLOAD' };
  }
  return {
    ok: true,
    accessToken: parsed.data.accessToken,
    expiresAt: parsed.data.expiresAt,
    enterpriseRealm: parsed.data.enterpriseRealm,
  };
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

    async getBusinessSessionUpstreamToken(businessSessionId: string): Promise<UpstreamTokenResult> {
      const res = await fetch(
        `${config.platformApiInternalUrl}/api/v1/internal/business-sessions/upstream-token`,
        {
          method: 'POST',
          headers: serviceHeaders,
          body: JSON.stringify({ businessSessionId }),
          signal: AbortSignal.timeout(5_000),
        }
      );
      return parseUpstreamTokenResponse(res);
    },

    async getUserUpstreamToken(userId: string): Promise<UpstreamTokenResult> {
      const res = await fetch(
        `${config.platformApiInternalUrl}/api/v1/internal/users/upstream-token`,
        {
          method: 'POST',
          headers: serviceHeaders,
          body: JSON.stringify({ userId }),
          signal: AbortSignal.timeout(5_000),
        }
      );
      return parseUpstreamTokenResponse(res);
    },
  };
}
