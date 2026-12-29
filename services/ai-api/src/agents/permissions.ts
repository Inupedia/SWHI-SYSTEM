import type {
  AiAppPolicy,
  AiBlockedSkillToolItem,
  AiCallerId,
  AiEffectivePermissionPreviewRequest,
  AiEffectivePermissionPreviewResponse,
  AiSkillDefinition,
  AppAiToolDescriptor,
  AppAiToolId,
} from '@swhi/system-contracts';

/**
 * Evaluates the exact ADR-040 authorization ceiling and Skill activation preview:
 *
 * ceiling = userTools ∩ enabledAppPolicyTools ∩ agentScopeTools ∩ audienceTools ∩ (parentTools ?? U)
 * active  = ceiling ∩ (baseTools ∪ skillDeclaredTools)
 *
 * Explicitly enumerates every Skill-declared tool that is blocked by the ceiling
 * and whether the agent is eligible for shared group chats.
 */
export function evaluateEffectiveAgentPermissions(params: {
  request: AiEffectivePermissionPreviewRequest;
  userAuthorizedTools: readonly AppAiToolDescriptor[];
  allDeclaredTools: readonly AppAiToolDescriptor[];
  policies: readonly AiAppPolicy[];
  mountedSkills: readonly AiSkillDefinition[];
}): AiEffectivePermissionPreviewResponse {
  const { request, userAuthorizedTools, allDeclaredTools, policies, mountedSkills } = params;

  const enabledPolicyApps = new Set<string>(
    policies.filter((p) => p.enabled).map((p) => p.appId)
  );
  const requestedApps: AiCallerId[] =
    request.allowedAppIds.length > 0
      ? request.allowedAppIds
      : (policies.map((p) => p.appId) as AiCallerId[]);

  const effectiveAppIds = requestedApps.filter((appId) => enabledPolicyApps.has(appId));
  const disabledRequestedAppIds = requestedApps.filter((appId) => !enabledPolicyApps.has(appId));

  const userGrantedSet = new Set<AppAiToolId>(userAuthorizedTools.map((d) => d.tool.id));
  const parentSet = request.parentAllowedToolIds
    ? new Set<AppAiToolId>(request.parentAllowedToolIds)
    : null;
  const agentAllowSet =
    request.toolPolicy === 'allowlist' ? new Set<AppAiToolId>(request.allowedToolIds) : null;

  const isToolAppPolicyEnabled = (desc: AppAiToolDescriptor): boolean => {
    if (desc.appId.startsWith('system.')) return true;
    return enabledPolicyApps.has(desc.appId);
  };

  const isToolAudienceAllowed = (desc: AppAiToolDescriptor): boolean => {
    if (request.audienceMode !== 'shared') return true;
    // Shared group chats forbid personal-only mutation/private tools not safe for group scope
    return desc.tool.executionTarget !== 'client';
  };

  const authorizationCeilingToolIds: AppAiToolId[] = [];
  if (request.toolPolicy !== 'none') {
    for (const desc of userAuthorizedTools) {
      const toolId = desc.tool.id;
      if (!isToolAppPolicyEnabled(desc)) continue;
      if (!isToolAudienceAllowed(desc)) continue;
      if (parentSet && !parentSet.has(toolId)) continue;
      if (agentAllowSet && !agentAllowSet.has(toolId)) continue;
      authorizationCeilingToolIds.push(toolId);
    }
  }
  authorizationCeilingToolIds.sort();
  const ceilingSet = new Set<AppAiToolId>(authorizationCeilingToolIds);

  const skillDeclaringMap = new Map<AppAiToolId, string[]>();
  for (const skill of mountedSkills) {
    for (const toolId of skill.declaredTools) {
      const list = skillDeclaringMap.get(toolId) ?? [];
      list.push(skill.slug);
      skillDeclaringMap.set(toolId, list);
    }
  }

  const skillActivatedToolIds: AppAiToolId[] = [];
  const blockedSkillTools: AiBlockedSkillToolItem[] = [];
  const allDeclaredById = new Map(allDeclaredTools.map((d) => [d.tool.id, d]));

  for (const [toolId, skillSlugs] of [...skillDeclaringMap.entries()].sort(([a], [b]) =>
    a.localeCompare(b)
  )) {
    if (ceilingSet.has(toolId)) {
      skillActivatedToolIds.push(toolId);
      continue;
    }

    const desc = allDeclaredById.get(toolId);
    let reason = '超出当前智能体授权上限';
    if (request.toolPolicy === 'none') {
      reason = '智能体已设为「禁用全部工具」，Skill 无法激活任何工具';
    } else if (agentAllowSet && !agentAllowSet.has(toolId)) {
      reason = '未列入该智能体的工具白名单（Skill 不能突破智能体授权上限）';
    } else if (!userGrantedSet.has(toolId)) {
      reason = '当前调用用户缺少该工具所需的业务应用权限';
    } else if (desc && !isToolAppPolicyEnabled(desc)) {
      reason = `所属应用（${desc.appName}）尚未在 AI 应用准入策略中启用`;
    } else if (parentSet && !parentSet.has(toolId)) {
      reason = '超出父智能体任务委派的权限范围';
    } else if (request.audienceMode === 'shared') {
      reason = '多人共享群聊会话不支持客户端私有动作工具';
    }

    blockedSkillTools.push({
      toolId,
      declaredBySkills: skillSlugs.sort(),
      reason,
    });
  }

  const personalSkillSlugs = mountedSkills
    .filter((s) => s.scope === 'personal' || s.publishStatus !== 'published')
    .map((s) => s.slug)
    .sort();

  let groupChatIneligibleReason: string | null = null;
  if (request.scope !== 'org') {
    groupChatIneligibleReason = '个人级智能体仅限本人工作台与 1v1 使用，升级发布为组织级后方可入群';
  } else if (request.publishStatus !== 'published') {
    groupChatIneligibleReason = '智能体尚未正式发布，暂不可在多人共享群聊中使用';
  } else if (personalSkillSlugs.length > 0) {
    groupChatIneligibleReason = `挂载了个人级或未发布 Skill（${personalSkillSlugs.join('、')}），群聊严禁挂载个人 Skill`;
  } else if (
    request.allowedAppIds.length > 0 &&
    !request.allowedAppIds.includes('system.message')
  ) {
    groupChatIneligibleReason = '允许调用入口未勾选「即时通讯 (system.message)」';
  }

  return {
    effectiveAppIds,
    disabledRequestedAppIds,
    authorizationCeilingToolIds,
    baseActiveToolIds: authorizationCeilingToolIds,
    skillActivatedToolIds,
    blockedSkillTools,
    personalSkillSlugs,
    groupChatEligible: groupChatIneligibleReason === null,
    groupChatIneligibleReason,
  };
}
