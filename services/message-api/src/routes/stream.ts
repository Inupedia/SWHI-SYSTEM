import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { requireMessageSession } from '../auth/session.js';
import type { MessageApiConfig } from '../config/env.js';
import type { MessageEventBus } from '../events/bus.js';

export function registerStreamRoute(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig,
  platformClient: PlatformAuthClient,
  eventBus: MessageEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get('/api/v1/stream', async (request, reply) => {
    const session = await requireMessageSession(request, reply, pool, config, false, platformClient);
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
    reply.raw.write(`event: connected\ndata: ${JSON.stringify({ userId: session.userId })}\n\n`);

    const unsubscribe = eventBus.subscribe((event) => {
      if (event.type === 'member.added' && event.userId === session.userId) {
        allowedConversations.add(event.conversationId);
        reply.raw.write(`event: member.added\ndata: ${JSON.stringify(event)}\n\n`);
        return;
      }
      if (event.type === 'member.removed' && event.userId === session.userId) {
        allowedConversations.delete(event.conversationId);
        reply.raw.write(`event: member.removed\ndata: ${JSON.stringify(event)}\n\n`);
        return;
      }
      if (!allowedConversations.has(event.conversationId)) return;
      reply.raw.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    });

    const keepalive = setInterval(() => {
      reply.raw.write(': keepalive\n\n');
    }, 25_000).unref();

    request.raw.on('close', () => {
      clearInterval(keepalive);
      unsubscribe();
    });
  });
}
