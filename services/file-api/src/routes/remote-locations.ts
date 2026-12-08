import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { requireFileSession, sendError, verifyTrustedOrigin } from '../auth/session.js';
import type { FileApiConfig } from '../config/env.js';
import type { RemoteStorageService } from '../storage/remote/remote-service.js';

const ConnectNasSchema = z.object({
  username: z.string().trim().min(1).max(120),
  password: z.string().min(1).max(256),
  domain: z.string().trim().max(120).optional(),
  persistence: z.enum(['persistent', 'session']).default('persistent'),
});

export function registerRemoteLocationRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  remoteStorage: RemoteStorageService
): void {
  // Bind per-user NAS credentials (verified live before saving encrypted or session-only)
  app.post<{ Params: { locationId: string } }>('/api/v1/locations/:locationId/connect', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;

    const locationId = request.params.locationId.trim();
    const parsed = ConnectNasSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', '请输入有效的 NAS 账号和密码', request.id);
    }

    const result = await remoteStorage.connect(locationId, session, parsed.data, request.id);
    if (!result.ok) {
      return sendError(reply, result.statusCode, result.code, result.message, request.id);
    }
    return reply.code(200).send({ location: result.location });
  });

  // Disconnect & purge user's NAS credentials + cached refs
  app.delete<{ Params: { locationId: string } }>('/api/v1/locations/:locationId/connect', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;

    const locationId = request.params.locationId.trim();
    const ok = await remoteStorage.disconnect(locationId, session, request.id);
    if (!ok) {
      return sendError(reply, 404, 'LOCATION_NOT_FOUND', '未找到该远程存储位置', request.id);
    }
    return reply.code(200).send({ disconnected: true });
  });

  // Force re-probe remote NAS connectivity & capacity
  app.post<{ Params: { locationId: string } }>('/api/v1/locations/:locationId/test', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;

    const locationId = request.params.locationId.trim();
    const location = await remoteStorage.testConnection(locationId, session);
    if (!location) {
      return sendError(reply, 404, 'LOCATION_NOT_FOUND', '未找到该远程存储位置', request.id);
    }
    return reply.code(200).send({ location });
  });
}
