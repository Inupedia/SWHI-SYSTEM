import { randomUUID } from 'node:crypto';
import type {
  BasePlatformAuthClient,
  QueryableDb,
  VerifiedBusinessSession,
} from '@swhi/service-kit';
import {
  AI_WORKSPACE_APP_ID,
  AiActiveWorkspaceContextSchema,
  AiAgentDraftTrialDiagnosticsSchema,
  AiAgentDraftTrialInputSchema,
  AiAgentRunResponseSchema,
  ApiErrorEnvelopeSchema,
  type AiSkillDefinition,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { recordAiUsage } from '../audit/audit.js';
import { recordAiTaskRun } from '../audit/task-runs.js';
import { isAiAdmin, requireAiSession, sendAiError } from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import { checkCallerPolicyAndSettings } from '../inference/policy-gate.js';
import { UpstreamInferenceError } from '../inference/upstream.js';
import { runSwhiAgentTurn } from '../orchestrator/agent-runtime.js';
import {
  isBrokerAuthOrLockError,
  type AiToolBrokerAdapter,
} from '../orchestrator/tool-broker-client.js';
import { listAiAppPolicies } from '../policies/store.js';
import { computeAgentContentSha256 } from '../skills/snapshot-fs.js';
import { getAiSkillBySlug } from '../skills/store.js';
import { evaluateEffectiveAgentPermissions } from './permissions.js';
import { getAiAgentBySlug } from './store.js';

const AiAgentDraftTrialRequestSchema = z
  .object({
    prompt: z.string().trim().min(1).max(16_000),
    draft: AiAgentDraftTrialInputSchema,
    activeContext: AiActiveWorkspaceContextSchema.nullable().optional(),
  })
  .strict();

const AiAgentDraftTrialResponseSchema = z.object({
  run: AiAgentRunResponseSchema,
  diagnostics: AiAgentDraftTrialDiagnosticsSchema,
});

/**
 * Ephemeral Draft Trial Run (`POST /api/v1/ai/agents/trial-run`):
 * Executes an unsaved or saved Agent draft under the exact live authorization ceiling
 * formula (`draft:<sha256>`) without writing to `ai_agents` or spamming `ai_agent_versions`.
 */
export function registerAiAgentDraftTrialRoutes(
  app: FastifyInstance,
  deps: {
    db: QueryableDb;
    config: AiApiConfig;
    platformClient?: BasePlatformAuthClient;
    toolBroker: AiToolBrokerAdapter;
    fetchImpl?: typeof fetch;
  }
): void {
  const { db, config, platformClient, toolBroker, fetchImpl } = deps;
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  const requireUser = async (
    request: FastifyRequest & { aiSession?: VerifiedBusinessSession },
    reply: FastifyReply
  ) => {
    const session = await requireAiSession(request, reply, db, config, platformClient);
    if (!session) return reply;
    request.aiSession = session;
  };

  typedApp.post(
    '/api/v1/ai/agents/trial-run',
    {
      schema: {
        tags: ['Playground'],
        summary: 'Run an ephemeral draft trial turn without creating a version snapshot, returning execution diagnostics',
        operationId: 'runAiAgentDraftTrial',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: AiAgentDraftTrialRequestSchema,
        response: {
          200: AiAgentDraftTrialResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          429: ApiErrorEnvelopeSchema,
          502: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const startedAt = Date.now();
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const admin = isAiAdmin(session);
      const { draft, prompt, activeContext } = request.body;

      if (draft.scope === 'org' && !admin) {
        return sendAiError(
          reply,
          403,
          'FORBIDDEN',
          '仅管理员可按组织级作用域试运行草稿；普通员工请切换为个人级',
          request.id
        );
      }
      if (draft.allowedAppIds.length > 0 && !draft.allowedAppIds.includes(AI_WORKSPACE_APP_ID)) {
        return sendAiError(
          reply,
          403,
          'AI_AGENT_FORBIDDEN',
          '当前智能体草稿未勾选「AI 中心个人工作台」入口，无法在工作台试运行',
          request.id
        );
      }

      const gate = await checkCallerPolicyAndSettings(
        db,
        config,
        AI_WORKSPACE_APP_ID,
        draft.role,
        reply,
        request.id
      );
      if (!gate) return;

      const actorProof = session.platformBusinessSessionId
        ? { platformBusinessSessionId: session.platformBusinessSessionId }
        : undefined;

      const uniqueSkillSlugs = [...new Set(draft.skillSlugs)];
      const [userCatalog, policies, rawSkills, rawSavedAgent] = await Promise.all([
        toolBroker.fetchCatalog(session.user.id, undefined, { actorProof }),
        listAiAppPolicies(db),
        Promise.all(
          uniqueSkillSlugs.map((sk) =>
            getAiSkillBySlug(db, sk, {
              userId: session.user.id,
              isAdmin: admin,
            })
          )
        ),
        draft.slug
          ? getAiAgentBySlug(db, draft.slug, { userId: session.user.id, isAdmin: admin })
          : Promise.resolve(null),
      ]);
      const savedAgent =
        rawSavedAgent &&
        (rawSavedAgent.scope ?? 'org') === draft.scope &&
        (draft.scope === 'org' || rawSavedAgent.ownerUserId === session.user.id)
          ? rawSavedAgent
          : null;

      if (isBrokerAuthOrLockError(userCatalog.brokerError)) {
        return sendAiError(
          reply,
          userCatalog.brokerError.statusCode,
          userCatalog.brokerError.code,
          userCatalog.brokerError.message,
          request.id
        );
      }

      const mountedSkills: AiSkillDefinition[] = [];
      for (let i = 0; i < uniqueSkillSlugs.length; i += 1) {
        const sk = rawSkills[i];
        if (!sk) {
          return sendAiError(
            reply,
            400,
            'SKILL_NOT_FOUND',
            `草稿挂载的 Skill「${uniqueSkillSlugs[i]}」不存在或无权访问`,
            request.id
          );
        }
        if (sk.scope === 'personal' && sk.ownerUserId !== session.user.id) {
          return sendAiError(
            reply,
            403,
            'FORBIDDEN',
            `不可在试运行中挂载他人创建的个人级 Skill「${sk.name}」`,
            request.id
          );
        }
        if (draft.scope === 'org' && (sk.scope !== 'org' || sk.publishStatus !== 'published')) {
          return sendAiError(
            reply,
            400,
            'ORG_AGENT_PERSONAL_SKILL_FORBIDDEN',
            `组织级智能体不可挂载个人级或未发布 Skill「${sk.name}」`,
            request.id
          );
        }
        if (sk.enabled) mountedSkills.push(sk);
      }

      const preview = evaluateEffectiveAgentPermissions({
        request: {
          scope: draft.scope,
          publishStatus: draft.publishStatus,
          allowedAppIds: draft.allowedAppIds,
          toolPolicy: draft.toolPolicy,
          allowedToolIds: draft.allowedToolIds,
          skillSlugs: mountedSkills.map((s) => s.slug),
          audienceMode: 'private',
        },
        userAuthorizedTools: userCatalog.tools,
        allDeclaredTools: userCatalog.tools,
        policies,
        mountedSkills,
      });

      const effectiveSlug = draft.slug ?? 'ephemeral-draft';
      const contentSha256 = computeAgentContentSha256({
        slug: effectiveSlug,
        name: draft.name,
        description: draft.description || `${draft.name}草稿`,
        category: draft.category,
        role: draft.role,
        systemPrompt: draft.systemPrompt,
        allowedAppIds: draft.allowedAppIds,
        toolPolicy: draft.toolPolicy,
        allowedToolIds: draft.allowedToolIds,
        skillSlugs: uniqueSkillSlugs,
        allowedChildAgentSlugs: savedAgent?.allowedChildAgentSlugs ?? [],
        maxDelegationDepth: savedAgent?.maxDelegationDepth ?? 0,
        deliverables: savedAgent?.deliverables ?? [],
        starters: savedAgent?.starters ?? [],
      });
      const savedVersion = savedAgent?.currentVersion ?? null;
      const isUnsavedDraft = !savedAgent || (savedAgent.contentSha256 ?? '') !== contentSha256;
      const versionTag = isUnsavedDraft
        ? `draft:${contentSha256.slice(0, 12)}`
        : `v${savedVersion ?? 1}`;

      const runId = randomUUID();
      try {
        const runRes = await runSwhiAgentTurn({
          db,
          callerAppId: AI_WORKSPACE_APP_ID,
          agentId: savedAgent?.id ?? `draft-${contentSha256.slice(0, 12)}`,
          agentSlug: effectiveSlug,
          agentName: draft.name,
          agentVersion: savedVersion ?? 1,
          sessionKey: `trial:${runId}`,
          reuseWarmSession: false,
          internalPublicUrl: config.internalPublicUrl,
          agentRunnerUrl: config.agentRunnerUrl,
          agentRunnerToken: config.agentRunnerToken,
          runId,
          settings: gate.settings,
          role: draft.role,
          actorUserId: session.user.id,
          actorLogin: session.user.login,
          actorProof,
          baseSystemPrompt: draft.systemPrompt,
          toolPolicy: preview.authorizationCeilingToolIds.length > 0 ? 'allowlist' : 'none',
          allowedToolIds: preview.authorizationCeilingToolIds,
          mountedSkills,
          messages: [{ role: 'user', content: prompt }],
          activeContext: activeContext ?? null,
          maxSteps: 6,
          maxModelCalls: gate.policy.maxModelCallsPerTask > 0 ? gate.policy.maxModelCallsPerTask : 6,
          softTokensBudget: gate.policy.softTokensPerTask,
          maxTokensBudget: gate.policy.maxTokensPerTask,
          deadlineMinutes: gate.policy.deadlineMinutes,
          allowedOrigins: config.allowedModelOrigins,
          toolBroker,
          fetchImpl,
        });

        const durationMs = Math.max(1, Date.now() - startedAt);
        await Promise.all([
          runRes.usageAlreadyRecorded
            ? Promise.resolve()
            : recordAiUsage(db, {
                callerAppId: AI_WORKSPACE_APP_ID,
                actorUserId: session.user.id,
                actorLogin: session.user.login,
                correlationId: `trial:${effectiveSlug}`,
                model: runRes.model,
                role: draft.role,
                ...runRes.usage,
                durationMs,
                outcome: 'success',
              }),
          recordAiTaskRun(db, {
            runId: runRes.runId,
            callerAppId: AI_WORKSPACE_APP_ID,
            agentSlug: isUnsavedDraft ? `draft:${effectiveSlug}` : effectiveSlug,
            actorUserId: session.user.id,
            actorLogin: session.user.login,
            correlationId: `trial:${versionTag}`,
            model: runRes.model,
            role: draft.role,
            status: 'succeeded',
            modelCalls: runRes.usage.modelCalls,
            steps: runRes.steps,
            evidenceCount: runRes.evidence?.length ?? 0,
            mutationPlanCount: runRes.outputs.filter((o) => o.renderer === 'mutation-plan').length,
            totalTokens: runRes.usage.totalTokens,
            durationMs,
          }).catch(() => {}),
        ]);

        const activatedSet = new Set<string>();
        const calledToolIds: string[] = [];
        for (const step of runRes.steps) {
          if (step.toolId === 'ai.workspace.load_skill') {
            const matched = mountedSkills.find(
              (s) =>
                step.title.includes(s.slug) ||
                step.title.includes(s.name) ||
                (step.summary ?? '').includes(s.slug) ||
                (step.summary ?? '').includes(s.name)
            );
            if (matched) activatedSet.add(matched.slug);
          } else if (step.toolId === 'ai.workspace.read_skill_reference') {
            const matched = mountedSkills.find(
              (s) => step.title.includes(s.slug) || step.title.includes(s.name)
            );
            if (matched) activatedSet.add(matched.slug);
          } else {
            calledToolIds.push(step.toolId);
          }
        }

        return reply.code(200).send({
          run: runRes,
          diagnostics: {
            versionTag,
            savedVersion,
            isUnsavedDraft,
            contentSha256,
            model: runRes.model,
            role: draft.role,
            mountedSkills: mountedSkills.map((s) => ({
              slug: s.slug,
              name: s.name,
              version: s.currentVersion,
            })),
            activatedSkillSlugs: [...activatedSet],
            authorizationCeilingToolIds: preview.authorizationCeilingToolIds,
            calledToolIds,
            blockedSkillTools: preview.blockedSkillTools,
          },
        });
      } catch (error) {
        const err =
          error instanceof UpstreamInferenceError
            ? error
            : new UpstreamInferenceError(502, 'AI_UPSTREAM_UNAVAILABLE', '草稿试运行调用失败');
        return sendAiError(reply, err.statusCode, err.code, err.message, request.id);
      }
    }
  );
}
