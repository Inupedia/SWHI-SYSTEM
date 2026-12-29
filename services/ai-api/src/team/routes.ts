import type { QueryableDb } from '@swhi/service-kit';
import {
  AiInternalTeamResumeRequestSchema,
  AiInternalTeamRunRequestSchema,
  AiTeamRunResponseSchema,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getAiAgentBySlug } from '../agents/store.js';
import {
  enforceBoundCallerAppId,
  extractIncomingAiActorProof,
  requireInternalAiAuth,
  sendAiError,
} from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import { checkCallerPolicyAndSettings } from '../inference/policy-gate.js';
import { readDecryptedAiModelSettings } from '../models/settings.js';
import {
  createPlatformAiToolBrokerClient,
  type AiToolBrokerAdapter,
} from '../orchestrator/tool-broker-client.js';
import { getLockedAiAgentSnapshot } from '../skills/version-lock.js';
import { TeamBackgroundScheduler } from './background-scheduler.js';
import {
  resumeExistingAgentTeamRun,
  startNewAgentTeamRun,
} from './coordinator.js';
import {
  buildTeamRunSnapshotResponse,
  getTeamRunWithTasks,
} from './store.js';

export function registerAiInternalTeamRoutes(
  app: FastifyInstance,
  deps: {
    db: QueryableDb;
    config: AiApiConfig;
    toolBroker?: AiToolBrokerAdapter;
    fetchImpl?: typeof fetch;
    enableBackgroundScheduler?: boolean;
  }
): TeamBackgroundScheduler {
  const { db, config, fetchImpl } = deps;
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const toolBroker =
    deps.toolBroker ??
    createPlatformAiToolBrokerClient({
      platformApiInternalUrl: config.platformApiInternalUrl,
      internalToken: config.brokerToken ?? config.internalToken,
      fetchImpl,
    });

  const scheduler = new TeamBackgroundScheduler({
    db,
    config,
    toolBroker,
    fetchImpl,
    onError: (err, teamRunId) => {
      app.log.warn({ err, teamRunId }, 'TeamBackgroundScheduler execution error');
    },
  });

  if (deps.enableBackgroundScheduler ?? config.nodeEnv !== 'test') {
    app.addHook('onReady', async () => {
      scheduler.start();
    });
  }
  app.addHook('onClose', async () => {
    await scheduler.stop();
  });

  typedApp.get(
    '/api/v1/internal/ai/team/:teamRunId',
    {
      schema: {
        hide: true,
        params: z.object({ teamRunId: z.string().uuid() }),
        response: { 200: AiTeamRunResponseSchema },
      },
      preValidation: async (request, reply) => {
        if (!requireInternalAiAuth(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const loaded = await getTeamRunWithTasks(db, request.params.teamRunId);
      if (!loaded) {
        return sendAiError(reply, 404, 'TEAM_RUN_NOT_FOUND', '协作任务不存在', request.id);
      }
      const { run, tasks } = loaded;
      const boundCaller = enforceBoundCallerAppId(request, reply, run.caller_app_id);
      if (!boundCaller) return;

      const lockedVer = run.locked_roster?.[run.coordinator_agent_slug]?.agentVersion;
      const coordAgent =
        (lockedVer
          ? await getLockedAiAgentSnapshot(db, run.coordinator_agent_slug, lockedVer)
          : await getAiAgentBySlug(db, run.coordinator_agent_slug)) ?? null;
      const settings = await readDecryptedAiModelSettings(db, config).catch(() => null);

      return reply.code(200).send(
        buildTeamRunSnapshotResponse({
          run,
          tasks,
          coordinatorAgentName: coordAgent?.name ?? run.coordinator_agent_slug,
          model: settings?.model ?? config.fallbackModel,
        })
      );
    }
  );

  typedApp.post(
    '/api/v1/internal/ai/team/run',
    {
      schema: {
        hide: true,
        body: AiInternalTeamRunRequestSchema,
        response: { 200: AiTeamRunResponseSchema },
      },
      preValidation: async (request, reply) => {
        if (!requireInternalAiAuth(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const data = request.body;
      const boundCaller = enforceBoundCallerAppId(request, reply, data.callerAppId);
      if (!boundCaller) return;
      const actorProof = extractIncomingAiActorProof(request);

      const gate = await checkCallerPolicyAndSettings(
        db,
        config,
        boundCaller,
        'chat',
        reply,
        request.id
      );
      if (!gate) return;

      const out = await startNewAgentTeamRun({
        db,
        config,
        settings: gate.settings,
        policy: gate.policy,
        toolBroker,
        fetchImpl,
        onScheduleBackgroundRun: (id) => scheduler.trigger(id),
        callerAppId: boundCaller,
        conversationId: data.conversationId,
        cardMessageId: data.cardMessageId,
        actorUserId: data.actorUserId,
        actorLogin: data.actorLogin,
        actorProof,
        coordinatorAgentSlug: data.coordinatorAgentSlug,
        participantAgentSlugs: data.participantAgentSlugs,
        goal: data.goal,
        messages: data.messages,
        activeContext: data.activeContext,
        audienceScope: data.audienceScope,
        asyncMode: data.asyncMode,
      });
      if (!out.ok) {
        return sendAiError(reply, out.status, out.code, out.message, request.id);
      }
      return reply.code(200).send(out.response);
    }
  );

  typedApp.post(
    '/api/v1/internal/ai/team/:teamRunId/resume',
    {
      schema: {
        hide: true,
        params: z.object({ teamRunId: z.string().uuid() }),
        body: AiInternalTeamResumeRequestSchema,
        response: { 200: AiTeamRunResponseSchema },
      },
      preValidation: async (request, reply) => {
        if (!requireInternalAiAuth(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const data = request.body;
      const boundCaller = enforceBoundCallerAppId(request, reply, data.callerAppId);
      if (!boundCaller) return;
      const actorProof = extractIncomingAiActorProof(request);

      const gate = await checkCallerPolicyAndSettings(
        db,
        config,
        boundCaller,
        'chat',
        reply,
        request.id
      );
      if (!gate) return;

      const out = await resumeExistingAgentTeamRun({
        db,
        config,
        settings: gate.settings,
        policy: gate.policy,
        toolBroker,
        fetchImpl,
        onScheduleBackgroundRun: (id) => scheduler.trigger(id),
        teamRunId: request.params.teamRunId,
        callerAppId: boundCaller,
        actorUserId: data.actorUserId,
        actorLogin: data.actorLogin,
        actorProof,
        humanAnswer: data.humanAnswer,
        planToken: data.planToken,
        committedPlanToken: data.committedPlanToken,
        planExecutionOutcome: data.planExecutionOutcome,
        audienceScope: data.audienceScope,
        asyncMode: data.asyncMode,
      });
      if (!out.ok) {
        return sendAiError(reply, out.status, out.code, out.message, request.id);
      }
      return reply.code(200).send(out.response);
    }
  );

  return scheduler;
}
