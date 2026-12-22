import {
  BusinessSessionUpstreamTokenResponseSchema,
  type BusinessSessionStatusResponse,
  type RedeemLaunchTicketResponse,
} from '@swhi/system-contracts';
import {
  createBasePlatformAuthClient,
  createServiceAuthHeaders,
  type BasePlatformAuthClient,
} from '@swhi/service-kit';
import type { FileApiConfig } from '../config/env.js';

export type RedeemedTicketPayload = RedeemLaunchTicketResponse;
export type BusinessSessionStatusResult = BusinessSessionStatusResponse;

export type UpstreamTokenResult =
  | { ok: true; accessToken: string; expiresAt: string; enterpriseRealm: string }
  | { ok: false; statusCode: number; code: string };

export interface PlatformAuthClient extends BasePlatformAuthClient {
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
  const baseClient = createBasePlatformAuthClient(config);
  const serviceHeaders = createServiceAuthHeaders(config.serviceId, config.serviceSecret);

  return {
    ...baseClient,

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
