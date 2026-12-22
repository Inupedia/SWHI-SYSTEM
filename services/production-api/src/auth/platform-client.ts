import {
  ApiErrorEnvelopeSchema,
  BusinessSessionUpstreamTokenResponseSchema,
  type BusinessSessionStatusResponse,
  type RedeemLaunchTicketResponse,
} from '@swhi/system-contracts';
import {
  createBasePlatformAuthClient,
  createServiceAuthHeaders,
  type BasePlatformAuthClient,
} from '@swhi/service-kit';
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

export interface PlatformAuthClient extends BasePlatformAuthClient {
  redeemLaunchTicket(ticket: string): Promise<RedeemLaunchTicketResponse | null>;
  checkBusinessSessionStatus(businessSessionId: string): Promise<BusinessSessionStatusResponse>;
  getBusinessSessionUpstreamToken?(businessSessionId: string): Promise<UpstreamTokenResult>;
}

export function createPlatformAuthClient(config: ProductionApiConfig): PlatformAuthClient {
  const baseClient = createBasePlatformAuthClient({
    ...config,
    treatStatusHttpErrorAsInactive: true,
  });
  const serviceHeaders = createServiceAuthHeaders(config.serviceId, config.serviceSecret);

  return {
    ...baseClient,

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
