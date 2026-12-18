import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { resolveLocationPermission } from '../auth/scope.js';
import { createFileSessionGuard, sendError } from '../auth/session.js';
import type { FileApiConfig } from '../config/env.js';
import { toWirePayload, type FileEventBus, type NodeChangedEvent } from '../events/node-events.js';
import { PostgresOutboxEventBus } from '../events/outbox.js';
import { ApiErrorEnvelopeSchema, FileEventsQuerySchema } from '../schemas.js';

export interface EventRoutesOptions {
  heartbeatIntervalMs?: number;
  sessionCheckIntervalMs?: number;
}

const DEFAULT_HEARTBEAT_MS = 25_000;
const DEFAULT_SESSION_CHECK_MS = 5_000;

export function registerEventRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  eventBus: FileEventBus,
  options: EventRoutesOptions = {}
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireReadSession = createFileSessionGuard(pool, config, platformClient);
  const heartbeatIntervalMs = options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_MS;
  const sessionCheckIntervalMs = options.sessionCheckIntervalMs ?? DEFAULT_SESSION_CHECK_MS;

  const activeCleanups = new Set<() => void>();

  app.addHook('onClose', async () => {
    for (const cleanup of [...activeCleanups]) {
      cleanup();
    }
    activeCleanups.clear();
  });

  // SSE stream (non-JSON text/event-stream response enriched in OpenAPI transformObject)
  typedApp.get(
    '/api/v1/events',
    {
      schema: {
        tags: ['Events'],
        summary: 'Subscribe to permission-isolated lightweight SSE directory invalidation events',
        operationId: 'streamFileEvents',
        security: [{ sessionCookie: [] }],
        querystring: FileEventsQuerySchema,
        response: {
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireReadSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;

      const filterLocationId = request.query.locationId;
      if (filterLocationId) {
        const { location, permission } = await resolveLocationPermission(pool, session.user, filterLocationId);
        if (!location) {
          return sendError(reply, 404, 'LOCATION_NOT_FOUND', 'Storage location not found', request.id);
        }
        if (permission === 'none') {
          return sendError(reply, 403, 'FORBIDDEN', 'You do not have access to this space', request.id);
        }
      }

      reply.hijack();
      const raw = reply.raw;
      raw.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'private, no-cache, no-store, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
      });

      let closed = false;
      let checkingSession = false;

      const writeFrame = (eventName: string, data: unknown, id?: number): void => {
        if (closed || raw.writableEnded || raw.destroyed) return;
        const idLine = id !== undefined ? `id: ${id}\n` : '';
        raw.write(`${idLine}event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      const handleEvent = (event: NodeChangedEvent): void => {
        if (closed) return;
        if (filterLocationId && event.locationId !== filterLocationId) return;

        // Strict permission isolation for personal spaces: ONLY owner receives events
        if (event.visibility.locationCategory === 'personal') {
          const matchesOwner =
            event.visibility.ownerUserId != null
              ? event.visibility.ownerUserId === session.user.id
              : event.visibility.ownerLogin === session.user.login;
          if (!matchesOwner) return;
          writeFrame('node.changed', toWirePayload(event), event.seq);
          return;
        }

        // Collaborative spaces: verify live read permission before delivering event
        void resolveLocationPermission(pool, session.user, event.locationId)
          .then(({ location, permission }) => {
            if (closed) return;
            if (!location || permission === 'none') return;
            writeFrame('node.changed', toWirePayload(event), event.seq);
          })
          .catch(() => {
            // Fail closed: never deliver event when permission check errors
          });
      };

      const unsubscribe = eventBus.subscribe(handleEvent);

      // Replay missed durable outbox events when client reconnects with Last-Event-ID
      const rawLastEventId = request.headers['last-event-id'];
      const parsedLastSeq =
        typeof rawLastEventId === 'string' && /^\d+$/.test(rawLastEventId.trim())
          ? Number(rawLastEventId.trim())
          : null;
      if (parsedLastSeq !== null && eventBus instanceof PostgresOutboxEventBus) {
        void eventBus
          .replayNodeEventsSince(parsedLastSeq, filterLocationId)
          .then((missed) => {
            for (const ev of missed) handleEvent(ev);
          })
          .catch(() => {});
      }

      const heartbeatTimer = setInterval(() => {
        writeFrame('keep-alive', { at: new Date().toISOString() });
      }, heartbeatIntervalMs).unref();

      const sessionTimer = setInterval(() => {
        if (closed || checkingSession) return;
        checkingSession = true;
        void Promise.all([
          pool.query(
            'SELECT 1 FROM fs_business_sessions WHERE id = $1 AND revoked_at IS NULL AND expires_at > now()',
            [session.id]
          ),
          platformClient.checkBusinessSessionStatus(session.platformBusinessSessionId),
        ])
          .then(([local, platform]) => {
            if (!local.rowCount || platform.status !== 'active') {
              closeStream();
            }
          })
          .catch(() => {
            closeStream();
          })
          .finally(() => {
            checkingSession = false;
          });
      }, sessionCheckIntervalMs).unref();

      const closeStream = (): void => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeatTimer);
        clearInterval(sessionTimer);
        unsubscribe();
        activeCleanups.delete(closeStream);
        request.raw.removeListener('close', closeStream);
        raw.removeListener('close', closeStream);
        if (!raw.writableEnded && !raw.destroyed) {
          raw.end();
        }
      };

      activeCleanups.add(closeStream);
      request.raw.once('close', closeStream);
      raw.once('close', closeStream);

      // Emit initial keep-alive immediately so clients know the SSE stream is open
      writeFrame('keep-alive', { at: new Date().toISOString() });
    }
  );
}
