import {
  ApiErrorEnvelopeSchema,
  BusinessSessionStatusResponseSchema,
  BusinessSessionUpstreamTokenResponseSchema,
  RedeemLaunchTicketResponseSchema,
  type BusinessSessionStatusResponse,
  type RedeemLaunchTicketResponse,
} from '@swhi/system-contracts';
import type { ProductionApiConfig } from '../config/env.js';

export type RedeemedTicketPayload = RedeemLaunchTicketResponse;

export type UpstreamTokenResult =
  | {
      ok: true;
      accessToken: string;
      expiresAt: string;
      enterpriseRealm: string;
    }
  | {
      ok: false;
      statusCode: number;
      code: string;
      message: string;
    };

export interface PlatformAuthClient {
  redeemLaunchTicket(ticket: string): Promise<RedeemLaunchTicketResponse | null>;
  checkBusinessSessionStatus(businessSessionId: string): Promise<BusinessSessionStatusResponse>;
  getBusinessSessionUpstreamToken?(businessSessionId: string): Promise<UpstreamTokenResult>;
}

export function createPlatformAuthClient(config: ProductionApiConfig): PlatformAuthClient {
  const serviceHeaders = {
    'content-type': 'application/json',
    'x-swhi-service-id': config.serviceId,
    'x-swhi-service-secret': config.serviceSecret,
  };

  return {
    async redeemLaunchTicket(ticket: string): Promise<RedeemLaunchTicketResponse | null> {
      const res = await fetch(`${config.platformApiInternalUrl}/api/v1/internal/launch-tickets/redeem`, {
        method: 'POST',
        headers: serviceHeaders,
        redirect: 'manual',
        body: JSON.stringify({
          ticket,
          appId: config.appId,
          audienceOrigin: config.audienceOrigin,
        }),
      });
      if (!res.ok) return null;
      const body = await res.json();
      const parsed = RedeemLaunchTicketResponseSchema.safeParse(body);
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
          redirect: 'manual',
          body: JSON.stringify({ businessSessionId }),
        }
      );
      if (!res.ok) {
        return { status: 'inactive' };
      }
      const body = await res.json();
      const parsed = BusinessSessionStatusResponseSchema.safeParse(body);
      return parsed.success ? parsed.data : { status: 'inactive' };
    },

    async getBusinessSessionUpstreamToken(
      businessSessionId: string
    ): Promise<UpstreamTokenResult> {
      let res: Response;
      try {
        res = await fetch(
          `${config.platformApiInternalUrl}/api/v1/internal/business-sessions/upstream-token`,
          {
            method: 'POST',
            headers: serviceHeaders,
            redirect: 'manual',
            signal: AbortSignal.timeout(8_000),
            body: JSON.stringify({ businessSessionId }),
          }
        );
      } catch {
        return {
          ok: false,
          statusCode: 503,
          code: 'PLATFORM_API_UNAVAILABLE',
          message: 'Platform API is temporarily unavailable',
        };
      }

      let body: unknown = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }

      if (res.ok) {
        const parsed = BusinessSessionUpstreamTokenResponseSchema.safeParse(body);
        if (!parsed.success) {
          return {
            ok: false,
            statusCode: 502,
            code: 'UPSTREAM_TOKEN_INVALID',
            message: 'Invalid upstream token payload from platform-api',
          };
        }
        return {
          ok: true,
          accessToken: parsed.data.accessToken,
          expiresAt: parsed.data.expiresAt,
          enterpriseRealm: parsed.data.enterpriseRealm,
        };
      }

      const parsedError = ApiErrorEnvelopeSchema.safeParse(body);
      if (parsedError.success) {
        return {
          ok: false,
          statusCode: res.status,
          code: parsedError.data.error.code,
          message: parsedError.data.error.message,
        };
      }

      return {
        ok: false,
        statusCode: res.status >= 400 && res.status < 600 ? res.status : 502,
        code: 'UPSTREAM_TOKEN_FETCH_FAILED',
        message: 'Failed to retrieve enterprise upstream token',
      };
    },
  };
}
