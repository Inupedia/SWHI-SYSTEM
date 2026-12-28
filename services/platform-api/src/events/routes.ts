import {
  AppIdSchema,
  PublishPlatformSyncEventInputSchema,
  isAppAllowedToPublishSyncTopic,
  type CollaborationTask,
  type SyncTopic,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { authenticateService } from '../auth/service-credentials.js';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';
import type { PlatformBusEnvelope, PlatformEventBus } from './bus.js';

interface ActivePlatformSseClient {
  sessionId: string;
  familyId: string;
  userId: string;
  grantedApps: Set<string>;
  onHeartbeat: () => void;
  onLocked: () => void;
  onExpired: (reason: string) => void;
}

class PlatformSseRevalidator {
  private readonly clients = new Set<ActivePlatformSseClient>();
  private timer: NodeJS.Timeout | null = null;
  private ticking = false;

  constructor(
    private readonly pool: Pool,
    private readonly tickIntervalMs = 25_000
  ) {}

  register(client: ActivePlatformSseClient): () => void {
    this.clients.add(client);
    if (!this.timer) {
      this.timer = setInterval(() => {
        void this.runTick();
      }, this.tickIntervalMs).unref();
    }
    return () => {
      this.clients.delete(client);
      if (this.clients.size === 0 && this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    };
  }

  async runTick(): Promise<void> {
    if (this.ticking || this.clients.size === 0) return;
    this.ticking = true;
    try {
      const snapshot = Array.from(this.clients);
      const sessionIds = Array.from(new Set(snapshot.map((c) => c.sessionId)));
      const res = await this.pool.query<{
        session_id: string;
        locked_at: Date | null;
        granted_apps: string[] | null;
      }>(
        `SELECT s.id AS session_id,
                s.locked_at,
                COALESCE(
                  array_agg(g.app_id) FILTER (WHERE a.enabled = true AND g.app_id IS NOT NULL),
                  '{}'
                ) AS granted_apps
         FROM sessions s
         INNER JOIN session_families f ON f.id = s.family_id AND f.revoked_at IS NULL
         INNER JOIN users u ON u.id = s.user_id AND u.status = 'active'
         LEFT JOIN app_grants g ON g.user_id = s.user_id
         LEFT JOIN apps a ON a.id = g.app_id
         WHERE s.id = ANY($1::uuid[])
           AND s.revoked_at IS NULL
           AND s.expires_at > now()
         GROUP BY s.id`,
        [sessionIds]
      );

      const bySession = new Map(res.rows.map((r) => [r.session_id, r]));
      for (const client of snapshot) {
        const row = bySession.get(client.sessionId);
        if (!row) {
          client.onExpired('session_revoked_or_expired');
          continue;
        }
        if (row.locked_at) {
          client.onLocked();
          continue;
        }
        client.grantedApps = new Set(row.granted_apps ?? []);
        client.onHeartbeat();
      }
    } catch {
      for (const client of Array.from(this.clients)) {
        client.onHeartbeat();
      }
    } finally {
      this.ticking = false;
    }
  }

  close(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.clients.clear();
  }
}

async function loadUserGrantedApps(pool: Pool, userId: string): Promise<Set<string>> {
  const res = await pool.query<{ app_id: string }>(
    `SELECT g.app_id
     FROM app_grants g
     INNER JOIN apps a ON a.id = g.app_id
     WHERE g.user_id = $1 AND a.enabled = true`,
    [userId]
  );
  return new Set(res.rows.map((r) => r.app_id));
}

const CATALOG_REFRESH_TOPICS = new Set<SyncTopic>([
  'catalog.apps.changed',
  'catalog.widgets.changed',
  'session.grants.changed',
]);

export function publishCollabTaskInvalidation(
  eventBus: PlatformEventBus | undefined,
  task: Pick<CollaborationTask, 'creatorUserId' | 'assigneeUserId'>,
  extraUserIds: readonly (string | null | undefined)[] = []
): void {
  if (!eventBus) return;
  const userIds = Array.from(
    new Set(
      [task.creatorUserId, task.assigneeUserId, ...extraUserIds].filter(
        (id): id is string => typeof id === 'string' && id.length > 0
      )
    )
  );
  if (userIds.length === 0) return;
  eventBus.publishSync({
    topic: 'todos.changed',
    scope: { kind: 'users', userIds },
  });
}

export function enrichPlatformEventsOpenApi(doc: {
  paths?: Record<string, { get?: { responses?: Record<string, unknown> } }>;
}): void {
  const eventsOp = doc.paths?.['/api/v1/me/events']?.get;
  if (!eventsOp) return;
  eventsOp.responses = {
    ...(eventsOp.responses ?? {}),
    '200': {
      description:
        'Server-Sent Events stream delivering user-scoped domain invalidation signals and session lock/expiry notifications',
      headers: {
        'Cache-Control': {
          description: 'Disables proxy and browser caching for the live event stream',
          schema: { type: 'string' },
        },
      },
      content: {
        'text/event-stream': {
          schema: { type: 'string' },
        },
      },
    },
  };
}

export function registerPlatformEventRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig,
  eventBus: PlatformEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const revalidator = new PlatformSseRevalidator(pool);

  app.addHook('onClose', async () => {
    revalidator.close();
  });

  typedApp.get(
    '/api/v1/me/events',
    {
      schema: {
        tags: ['Notifications'],
        summary: 'Subscribe to user-scoped real-time invalidation and session lifecycle SSE stream',
        operationId: 'streamMyPlatformEvents',
        security: [{ sessionCookie: [] }],
        response: {
          401: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireUnlockedSession(request, reply, config, false)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;
      const initialGrants = await loadUserGrantedApps(pool, session.userId);

      reply.hijack();
      const raw = reply.raw;
      raw.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'private, no-cache, no-store, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'X-Request-Id': String(request.id),
      });

      let closed = false;
      const writeFrame = (eventName: string, data: unknown, eventId?: string) => {
        if (closed || raw.writableEnded) return;
        if (eventId) {
          raw.write(`id: ${eventId}\n`);
        }
        raw.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      const clientState: ActivePlatformSseClient = {
        sessionId: session.sessionId,
        familyId: session.familyId,
        userId: session.userId,
        grantedApps: initialGrants,
        onHeartbeat: () => {
          if (!closed && !raw.writableEnded) {
            raw.write(': keepalive\n\n');
          }
        },
        onLocked: () => {
          writeFrame('session.locked', { type: 'session.locked' });
          cleanup(true);
        },
        onExpired: (reason) => {
          writeFrame('session.expired', { type: 'session.expired', reason });
          cleanup(true);
        },
      };

      const refreshGrantsAsync = () => {
        void loadUserGrantedApps(pool, session.userId)
          .then((next) => {
            clientState.grantedApps = next;
          })
          .catch(() => {});
      };

      const unsubBus = eventBus.subscribe((envelope: PlatformBusEnvelope) => {
        if (closed || raw.writableEnded) return;

        if (envelope.kind === 'session') {
          const sig = envelope.signal;
          if (sig.userId !== session.userId) return;
          if (sig.familyId && sig.familyId !== session.familyId) return;
          if (sig.sessionId && sig.sessionId !== session.sessionId) return;
          if (sig.action === 'locked') {
            clientState.onLocked();
          } else {
            clientState.onExpired(sig.reason ?? 'session_revoked');
          }
          return;
        }

        const { scope, event } = envelope;
        let visible = false;
        if (scope.kind === 'broadcast') {
          visible = true;
        } else if (scope.kind === 'app') {
          visible =
            clientState.grantedApps.has(scope.appId) || CATALOG_REFRESH_TOPICS.has(event.topic);
        } else if (scope.kind === 'users') {
          const userMatched = scope.userIds.includes(session.userId);
          const appMatched =
            !scope.appId ||
            clientState.grantedApps.has(scope.appId) ||
            CATALOG_REFRESH_TOPICS.has(event.topic);
          visible = userMatched && appMatched;
        }

        if (!visible) return;
        if (CATALOG_REFRESH_TOPICS.has(event.topic)) {
          refreshGrantsAsync();
        }
        writeFrame('sync.invalidated', { type: 'sync.invalidated', ...event }, event.eventId);
      });

      const unsubRevalidator = revalidator.register(clientState);

      function cleanup(endStream: boolean): void {
        if (closed) return;
        closed = true;
        unsubBus();
        unsubRevalidator();
        if (endStream && !raw.writableEnded) {
          raw.end();
        }
      }

      request.raw.on('close', () => cleanup(false));
      request.raw.on('error', () => cleanup(false));
      raw.on('close', () => cleanup(false));
      raw.on('error', () => cleanup(false));

      writeFrame('connected', {
        type: 'connected',
        serverTime: new Date().toISOString(),
      });
    }
  );

  typedApp.post(
    '/api/v1/internal/events/publish',
    {
      schema: {
        hide: true,
        body: PublishPlatformSyncEventInputSchema,
        response: {
          202: z.object({
            accepted: z.literal(true),
            eventId: z.string(),
          }),
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const svc = authenticateService(request, config.serviceCredentials);
      if (!svc) {
        return sendApiError(
          reply,
          401,
          'UNAUTHORIZED_SERVICE',
          'Invalid service credentials',
          request.id
        );
      }

      const permitted =
        isAppAllowedToPublishSyncTopic(svc.appId, request.body.topic) ||
        isAppAllowedToPublishSyncTopic(svc.id, request.body.topic);
      if (!permitted) {
        return sendApiError(
          reply,
          403,
          'TOPIC_FORBIDDEN',
          `Service "${svc.id}" is not authorized to publish topic "${request.body.topic}"`,
          request.id
        );
      }

      const parsedAppId = AppIdSchema.safeParse(svc.appId);
      const emitted = eventBus.publishSync({
        ...request.body,
        ...(parsedAppId.success ? { sourceAppId: parsedAppId.data } : {}),
      });
      return reply.code(202).send({
        accepted: true,
        eventId: emitted.eventId,
      });
    }
  );
}
