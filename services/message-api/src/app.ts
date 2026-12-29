import { randomUUID } from 'node:crypto';
import cookie from '@fastify/cookie';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import {
  buildRedactedLoggerOption,
  isTrustedSingleHopProxy,
  type AiInternalClient,
} from '@swhi/service-kit';
import type { Pool } from 'pg';
import { createHttpPlatformAuthClient, type PlatformAuthClient } from './auth/platform-client.js';
import { registerAuthRoutes } from './auth/routes.js';
import { sendError } from './auth/session.js';
import type { MessageApiConfig } from './config/env.js';
import { MessageEventBus } from './events/bus.js';
import { MessageGrantSyncWorker } from './events/grant-sync-outbox.js';
import {
  registerAgentCallbackRoute,
  registerAgentConversationRoutes,
  registerAgentStopRoute,
} from './routes/agent-stream-registry.js';
import { TeamCardReconciler } from './routes/agent-team-reconciler.js';
import { registerAgentTeamResumeRoute } from './routes/agent-team-resume-route.js';
import { registerCollabActionRoutes } from './routes/collab-actions.js';
import { registerCollaborationBffRoutes } from './routes/collaboration-bff.js';
import { registerConversationSettingsRoutes } from './routes/conversation-settings.js';
import { registerDraftRoutes } from './routes/drafts.js';
import { registerInternalCollabRoutes } from './routes/internal-collab.js';
import { registerMemberRoutes } from './routes/members.js';
import { registerMessageForwardingRoutes } from './routes/message-forwarding.js';
import { registerMessageRoutes } from './routes/messages.js';
import { registerProviderRoutes } from './routes/providers.js';
import { registerSearchAndAssetRoutes } from './routes/search-and-assets.js';
import { registerStreamRoute } from './routes/stream.js';

export interface BuildMessageAppOptions {
  pool: Pool;
  config: MessageApiConfig;
  platformClient?: PlatformAuthClient;
  aiClient?: AiInternalClient;
  logger?: FastifyServerOptions['logger'];
  enablePgListen?: boolean;
}

export async function buildApp(options: BuildMessageAppOptions): Promise<FastifyInstance> {
  const { pool, config } = options;
  const platformClient = options.platformClient ?? createHttpPlatformAuthClient(config);

  const app = Fastify({
    logger: buildRedactedLoggerOption(options.logger, {
      defaultEnabled: config.nodeEnv !== 'test',
    }),
    genReqId: () => randomUUID(),
    bodyLimit: 256 * 1024,
    trustProxy: isTrustedSingleHopProxy,
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  await app.register(cookie);

  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Cache-Control', 'no-store');
    reply.header('X-Request-Id', request.id);
    return payload;
  });

  app.setNotFoundHandler((request, reply) => {
    sendError(reply, 404, 'NOT_FOUND', 'Route not found', request.id);
  });

  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  typedApp.get('/health/live', async () => ({
    status: 'ok' as const,
    service: 'message-api' as const,
    timestamp: new Date().toISOString(),
  }));

  typedApp.get('/health/ready', async (_req, reply) => {
    try {
      await pool.query('SELECT 1');
      await pool.query('SELECT 1 FROM msg_conversations LIMIT 0');
      return reply.code(200).send({
        status: 'ok',
        service: 'message-api',
        timestamp: new Date().toISOString(),
      });
    } catch {
      return reply.code(503).send({ status: 'degraded', service: 'message-api' });
    }
  });

  const eventBus = new MessageEventBus(pool);
  const grantSyncWorker = new MessageGrantSyncWorker(pool, config, (err) => {
    app.log.warn({ err }, 'MessageGrantSyncWorker warning');
  });
  const teamReconciler = new TeamCardReconciler({
    pool,
    config,
    eventBus,
    aiClient: options.aiClient,
    onWarn: (err) => {
      app.log.warn({ err }, 'TeamCardReconciler warning');
    },
  });
  if (options.enablePgListen) {
    await eventBus.startPgBridge(config.databaseUrl, (err) => {
      app.log.warn({ err }, 'MessageEventBus PG LISTEN bridge warning');
    });
    grantSyncWorker.start();
    void teamReconciler.recoverInFlightTeamCards();
  }
  app.addHook('onClose', async () => {
    await teamReconciler.stop();
    grantSyncWorker.stop();
    await eventBus.close();
  });

  registerAuthRoutes(app, pool, config, platformClient);
  registerAgentConversationRoutes(app, pool, config, platformClient, eventBus, options.aiClient);
  registerAgentStopRoute(app, pool, config, platformClient);
  registerAgentCallbackRoute(app, pool, config, platformClient, eventBus, {
    aiClient: options.aiClient,
    reconciler: teamReconciler,
  });
  registerAgentTeamResumeRoute(
    app,
    pool,
    config,
    platformClient,
    eventBus,
    options.aiClient,
    teamReconciler
  );
  registerMessageRoutes(app, pool, config, platformClient, eventBus, options.aiClient, teamReconciler);
  registerConversationSettingsRoutes(app, pool, config, platformClient, eventBus);
  registerMessageForwardingRoutes(app, pool, config, platformClient, eventBus);
  registerSearchAndAssetRoutes(app, pool, config, platformClient);
  registerDraftRoutes(app, pool, config, platformClient, eventBus);
  registerStreamRoute(app, pool, config, platformClient, eventBus);
  registerMemberRoutes(app, pool, config, platformClient, eventBus, options.aiClient);
  registerCollaborationBffRoutes(app, pool, config, platformClient, eventBus);
  registerInternalCollabRoutes(app, pool, config, eventBus);
  registerProviderRoutes(app, pool, config);
  await registerCollabActionRoutes(app, pool, config, platformClient, eventBus);

  return app;
}
