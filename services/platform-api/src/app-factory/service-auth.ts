import type { FastifyReply, FastifyRequest } from 'fastify';
import { authenticateService, type ServiceIdentity } from '../auth/service-credentials.js';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';

/**
 * Publisher identity rule: the service credential's appId must equal the configured
 * publisher id (`APP_FACTORY_PUBLISHER_SERVICE_ID`, default `factory.publisher`).
 * The credential id itself is not required to match, so overlapping rotation
 * credentials for the same publisher appId keep working.
 *
 * `authenticateService` already rejects any browser `Origin` header, requires the
 * `x-swhi-service-id` / `x-swhi-service-secret` pair, and compares the secret hash
 * in constant time.
 */
export function requireFactoryPublisher(
  request: FastifyRequest,
  reply: FastifyReply,
  config: PlatformApiConfig
): ServiceIdentity | null {
  if (config.serviceCredentials.size === 0) {
    sendApiError(
      reply,
      503,
      'INTERNAL_AUTH_DISABLED',
      'No internal service credentials configured',
      request.id
    );
    return null;
  }
  const identity = authenticateService(request, config.serviceCredentials);
  if (!identity) {
    sendApiError(reply, 401, 'UNAUTHORIZED_SERVICE', 'Invalid internal service credential', request.id);
    return null;
  }
  if (identity.appId !== config.appFactoryPublisherServiceId) {
    sendApiError(
      reply,
      403,
      'PUBLISHER_FORBIDDEN',
      'Service credential is not the trusted App Factory publisher',
      request.id
    );
    return null;
  }
  return identity;
}
