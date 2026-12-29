import type { AiActorProofHeaders, QueryableDb } from '@swhi/service-kit';
import type {
  AiAgentDefinition,
  AiCallerId,
  AiSkillDefinition,
} from '@swhi/system-contracts';
import { evaluateEffectiveAgentPermissions } from '../agents/permissions.js';
import { validateAiAgentForCaller } from '../agents/store.js';
import {
  isBrokerAuthOrLockError,
  type AiToolBrokerAdapter,
} from '../orchestrator/tool-broker-client.js';
import { listAiAppPolicies } from '../policies/store.js';
import { getAiSkillBySlug } from '../skills/store.js';
import {
  getLockedAiAgentSnapshot,
  getLockedAiSkillSnapshot,
} from '../skills/version-lock.js';
import type { ResolvedTeamMember } from './dag-state.js';

export interface LockedTeamMemberSnapshot {
  agentVersion: number;
  skillVersions: Record<string, number>;
}

export type LockedTeamRosterMap = Record<string, LockedTeamMemberSnapshot>;

/**
 * Resolves team specialists under the platform invariant:
 * "业务内容锁定历史版本，治理状态与发起人权限实时复核"
 *
 * - On initial start (`lockedRoster` undefined): resolves live Agent & Skill definitions and
 *   captures their immutable `{ agentVersion, skillVersions }` into `lockedRoster`.
 * - On resume or restart recovery (`lockedRoster` present): loads historical Agent & Skill
 *   content snapshots (`ai_agent_versions` / `ai_skill_versions`), while STILL enforcing live
 *   governance (`enabled`, `scope === 'org'`, `publishStatus === 'published'`) and live tool
 *   authorization ceiling against the INITIATOR's user ID & `actorProof`.
 */
export async function validateAndResolveTeamMembers(params: {
  db: QueryableDb;
  toolBroker: AiToolBrokerAdapter;
  callerAppId: AiCallerId;
  initiatorUserId: string;
  initiatorActorProof?: AiActorProofHeaders;
  audienceMode: 'private' | 'shared';
  coordinatorSlug: string;
  participantSlugs: readonly string[];
  lockedRoster?: LockedTeamRosterMap | null;
}): Promise<
  | {
      ok: true;
      coordinator: ResolvedTeamMember;
      roster: Map<string, ResolvedTeamMember>;
      lockedRoster: LockedTeamRosterMap;
    }
  | { ok: false; status: number; code: string; message: string }
> {
  const uniqueSlugs = Array.from(
    new Set([params.coordinatorSlug, ...params.participantSlugs])
  );
  const [catalog, policies] = await Promise.all([
    params.toolBroker.fetchCatalog(params.initiatorUserId, undefined, {
      actorProof: params.initiatorActorProof,
    }),
    listAiAppPolicies(params.db),
  ]);
  if (isBrokerAuthOrLockError(catalog.brokerError)) {
    return {
      ok: false,
      status: catalog.brokerError.statusCode,
      code: catalog.brokerError.code,
      message: catalog.brokerError.message,
    };
  }

  const roster = new Map<string, ResolvedTeamMember>();
  const nextLockedRoster: LockedTeamRosterMap = {};

  for (const slug of uniqueSlugs) {
    // 1. Always re-verify live governance eligibility (disabled / unpublished / personal check)
    const liveChecked = await validateAiAgentForCaller(params.db, slug, params.callerAppId, {
      actorUserId: params.initiatorUserId,
      audienceMode: params.audienceMode,
    });
    if (!liveChecked.ok) return liveChecked;

    const lockedEntry = params.lockedRoster?.[liveChecked.agent.slug] ?? params.lockedRoster?.[slug];
    const agent: AiAgentDefinition = lockedEntry
      ? ((await getLockedAiAgentSnapshot(
          params.db,
          liveChecked.agent.slug,
          lockedEntry.agentVersion
        )) ?? liveChecked.agent)
      : liveChecked.agent;

    if (
      params.audienceMode === 'shared' &&
      (agent.scope !== 'org' || agent.publishStatus !== 'published')
    ) {
      return {
        ok: false,
        status: 403,
        code: 'AI_AGENT_GROUP_FORBIDDEN',
        message: `群聊多智能体协作仅允许已发布的组织级智能体（「${agent.name}」为个人或未发布状态）`,
      };
    }

    const skillSlugsToLoad = lockedEntry
      ? Object.keys(lockedEntry.skillVersions)
      : (agent.skillSlugs ?? []);

    const resolvedSkills = await Promise.all(
      skillSlugsToLoad.map(async (sk) => {
        const liveSkill = await getAiSkillBySlug(params.db, sk, {
          userId: params.initiatorUserId,
          audienceMode: 'private',
        });
        if (!liveSkill || !liveSkill.enabled) return null;
        if (!lockedEntry) return liveSkill;
        const lockedVer = lockedEntry.skillVersions[sk];
        return (await getLockedAiSkillSnapshot(params.db, sk, lockedVer)) ?? liveSkill;
      })
    );
    const activeSkills = resolvedSkills.filter(
      (s): s is AiSkillDefinition => s !== null && s.enabled
    );

    if (params.audienceMode === 'shared') {
      const illegalSkill = activeSkills.find(
        (s) => s.scope !== 'org' || s.publishStatus !== 'published'
      );
      if (illegalSkill) {
        return {
          ok: false,
          status: 403,
          code: 'AI_SKILL_GROUP_FORBIDDEN',
          message: `群聊协作禁止加载个人或未发布 Skill（「${illegalSkill.name}」）以防私人参考资料外泄`,
        };
      }
    }

    const preview = evaluateEffectiveAgentPermissions({
      request: {
        scope: agent.scope ?? 'org',
        publishStatus: agent.publishStatus ?? 'published',
        allowedAppIds: agent.allowedAppIds,
        toolPolicy: agent.toolPolicy,
        allowedToolIds: agent.allowedToolIds,
        skillSlugs: activeSkills.map((s) => s.slug),
        audienceMode: params.audienceMode,
      },
      userAuthorizedTools: catalog.tools,
      allDeclaredTools: catalog.tools,
      policies,
      mountedSkills: activeSkills,
    });
    if (params.audienceMode === 'shared' && !preview.groupChatEligible) {
      return {
        ok: false,
        status: 403,
        code: 'AI_AGENT_GROUP_FORBIDDEN',
        message: preview.groupChatIneligibleReason ?? `智能体「${agent.name}」不可用于群聊协同`,
      };
    }

    nextLockedRoster[agent.slug] = {
      agentVersion: lockedEntry?.agentVersion ?? agent.currentVersion ?? 1,
      skillVersions:
        lockedEntry?.skillVersions ??
        Object.fromEntries(activeSkills.map((s) => [s.slug, s.currentVersion])),
    };

    roster.set(agent.slug, {
      agent,
      skills: activeSkills,
      authorizedToolIds: preview.authorizationCeilingToolIds,
    });
  }

  const coordinator =
    roster.get(params.coordinatorSlug) ??
    [...roster.values()][0]!;

  return {
    ok: true,
    coordinator,
    roster,
    lockedRoster: nextLockedRoster,
  };
}
