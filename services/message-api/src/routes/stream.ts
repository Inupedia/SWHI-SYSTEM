import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { requireMessageSession } from '../auth/session.js';
import { SessionStatusRevalidator } from '../auth/session-revalidator.js';
import type { MessageApiConfig } from '../config/env.js';
import type { MessageEventBus, MessageStreamEnvelope } from '../events/bus.js';

function parseLastEventId(rawHeader: unknown, rawQuery?: string): number | null {
  const candidate =
    typeof rawHeader === 'string' && rawHeader.trim()
      ? rawHeader.trim()
      : typeof rawQuery === 'string' && rawQuery.trim()
        ? rawQuery.trim()
        : '';
  if (!/^\d+$/.test(candidate)) return null;
  const num = Number(candidate);
  return Number.isSafeInteger(num) && num >= 0 ? num : null;
}

export function registerStreamRoute(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig,
  platformClient: PlatformAuthClient,
  eventBus: MessageEventBus,
  revalidator = new SessionStatusRevalidator(pool, platformClient)
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  app.addHook('onClose', async () => {
    revalidator.close();
  });

  typedApp.get(
    '/api/v1/stream',
    {
      schema: {
        querystring: z.object({
          lastEventId: z.string().max(32).optional(),
        }),
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(
        request,
        reply,
        pool,
        config,
        false,
        platformClient
      );
      if (!session) return;

      const { rows } = await pool.query<{ conversation_id: string }>(
        `SELECT conversation_id FROM msg_conversation_members WHERE user_id = $1`,
        [session.userId]
      );
      const allowedConversations = new Set(rows.map((r) => r.conversation_id));

      reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });

      let closed = false;
      let highestEmittedSeq = 0;

      const writeSseFrame = (eventName: string, data: unknown, outboxSeq?: number) => {
        if (closed || reply.raw.writableEnded) return;
        if (outboxSeq !== undefined && outboxSeq > 0) {
          if (outboxSeq <= highestEmittedSeq) return;
          highestEmittedSeq = outboxSeq;
          reply.raw.write(`id: ${outboxSeq}\n`);
        }
        reply.raw.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      const deliverEnvelope = ({ event, outboxSeq }: MessageStreamEnvelope) => {
        if (closed || reply.raw.writableEnded) return;
        // Private per-user cross-device draft sync MUST NEVER fan out to other conversation members
        if (event.type === 'draft.updated') {
          if (event.userId === session.userId) {
            writeSseFrame('draft.updated', event, outboxSeq);
          }
          return;
        }
        if (event.type === 'member.added' && event.userId === session.userId) {
          allowedConversations.add(event.conversationId);
          writeSseFrame('member.added', event, outboxSeq);
          return;
        }
        if (event.type === 'member.removed' && event.userId === session.userId) {
          allowedConversations.delete(event.conversationId);
          writeSseFrame('member.removed', event, outboxSeq);
          return;
        }
        if (!allowedConversations.has(event.conversationId)) return;
        writeSseFrame(event.type, event, outboxSeq);
      };

      // Buffer live events arriving while Last-Event-ID replay query is in flight so zero gaps occur
      let replayComplete = false;
      const bufferedLive: MessageStreamEnvelope[] = [];
      const unsubscribe = eventBus.subscribe((envelope) => {
        if (!replayComplete) {
          bufferedLive.push(envelope);
          return;
        }
        deliverEnvelope(envelope);
      });

      const lastEventId = parseLastEventId(
        request.headers['last-event-id'],
        request.query.lastEventId
      );

      if (lastEventId !== null) {
        const replay = await eventBus.replaySince({
          afterSeq: lastEventId,
          userId: session.userId,
          allowedConversationIds: allowedConversations,
        });
        writeSseFrame(
          'connected',
          {
            userId: session.userId,
            replayedCount: replay.envelopes.length,
            fullSyncRequired: replay.fullSyncRequired,
          },
          replay.envelopes.length === 0 && replay.latestSeq > 0 ? replay.latestSeq : undefined
        );
        for (const env of replay.envelopes) {
          deliverEnvelope(env);
        }
      } else {
        const latestSeq = await eventBus.getLatestOutboxSeq();
        writeSseFrame(
          'connected',
          {
            userId: session.userId,
            replayedCount: 0,
            fullSyncRequired: false,
          },
          latestSeq > 0 ? latestSeq : undefined
        );
      }

      replayComplete = true;
      for (const env of bufferedLive) {
        deliverEnvelope(env);
      }
      bufferedLive.length = 0;

      let unregisterHeartbeat = () => {};
      const closeStream = (eventName?: 'session.expired' | 'session.locked', reason?: string) => {
        if (closed) return;
        closed = true;
        unregisterHeartbeat();
        unsubscribe();
        if (eventName && !reply.raw.writableEnded) {
          reply.raw.write(
            `event: ${eventName}\ndata: ${JSON.stringify({ reason: reason ?? eventName })}\n\n`
          );
        }
        if (!reply.raw.writableEnded) {
          reply.raw.end();
        }
      };

      unregisterHeartbeat = revalidator.register({
        sessionId: session.id,
        platformBusinessSessionId: session.platformBusinessSessionId ?? null,
        onAlive: () => {
          if (!closed && !reply.raw.writableEnded) {
            reply.raw.write(': keepalive\n\n');
          }
        },
        onExpired: (reason) => closeStream('session.expired', reason),
        onLocked: () => closeStream('session.locked', 'desktop_locked'),
      });

      request.raw.on('close', () => {
        closeStream();
      });
    }
  );
}
