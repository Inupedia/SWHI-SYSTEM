import type { QueryableDb } from '@swhi/service-kit';
import {
  AiInternalTeamResumeRequestSchema,
  AiInternalTeamRunRequestSchema,
  AiTeamRunResponseSchema,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  enforceBoundCallerAppId,
  extractIncomingAiActorProof,
  requireInternalAiAuth,
  sendAiError,
} from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import { checkCallerPolicyAndSettings } from '../inference/policy-gate.js';
import {
  createPlatformAiToolBrokerClient,
  type AiToolBrokerAdapter,
} from '../orchestrator/tool-broker-client.js';
import {
  resumeExistingAgentTeamRun,
  startNewAgentTeamRun,
} from './coordinator.js';

export function registerAiInternalTeamRoutes(
  app: FastifyInstance,
  deps: {
    db: QueryableDb;
    config: AiApiConfig;
    toolBroker?: AiToolBrokerAdapter;
    fetchImpl?: typeof fetch;
  }
): void {
  const { db, config, fetchImpl } = deps;
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const toolBroker =
    deps.toolBroker ??
    createPlatformAiToolBrokerClient({
      platformApiInternalUrl: config.platformApiInternalUrl,
      internalToken: config.brokerToken ?? config.internalToken,
      fetchImpl,
    });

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
        teamRunId: request.params.teamRunId,
        callerAppId: boundCaller,
        actorUserId: data.actorUserId,
        actorLogin: data.actorLogin,
        actorProof,
        humanAnswer: data.humanAnswer,
        committedPlanToken: data.committedPlanToken,
        audienceScope: data.audienceScope,
      });
      if (!out.ok) {
        return sendAiError(reply, out.status, out.code, out.message, request.id);
      }
      return reply.code(200).send(out.response);
    }
  );
}
