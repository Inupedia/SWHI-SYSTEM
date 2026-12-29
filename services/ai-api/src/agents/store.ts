import { randomUUID } from 'node:crypto';
import type { QueryableDb } from '@swhi/service-kit';
import type {
  AiAgentDefinition,
  AiAgentSummary,
  AiCallerId,
  AiGovernanceScope,
  AiPublishStatus,
  AiUpsertAgent,
} from '@swhi/system-contracts';
import type { AiApiConfig } from '../config/env.js';
import {
  computeAgentContentSha256,
  writeImmutableAgentSnapshotToDisk,
} from '../skills/snapshot-fs.js';
import { getAiSkillBySlug, type GovernanceActor } from '../skills/store.js';
import {
  loadAllMergedAgents,
  rowToCustomAgent,
  type AgentRow,
} from './row-mapper.js';

export async function listAiAgents(
  db: QueryableDb,
  options?: {
    includeDisabled?: boolean;
    viewerUserId?: string | null;
    isAdminView?: boolean;
    audienceMode?: 'private' | 'shared';
  }
): Promise<AiAgentDefinition[]> {
  const all = await loadAllMergedAgents(db);
  return all.filter((agent) => {
    const scope = agent.scope ?? 'org';
    const publishStatus = agent.publishStatus ?? 'published';
    if (!options?.includeDisabled && !agent.enabled) return false;
    if (options?.audienceMode === 'shared') {
      return scope === 'org' && publishStatus === 'published';
    }
    if (options?.isAdminView) {
      if (scope === 'org') return true;
      if (publishStatus === 'pending_review') return true;
      return Boolean(options.viewerUserId && agent.ownerUserId === options.viewerUserId);
    }
    if (scope === 'org' && publishStatus === 'published') return true;
    return Boolean(options?.viewerUserId && agent.ownerUserId === options.viewerUserId);
  });
}

export function toAgentSummary(agent: AiAgentDefinition): AiAgentSummary {
  const { systemPrompt: _ignored, ...summary } = agent;
  return summary;
}

export async function getAiAgentBySlug(
  db: QueryableDb,
  slug: string,
  viewer?: { userId?: string | null; isAdmin?: boolean; audienceMode?: 'private' | 'shared' }
): Promise<AiAgentDefinition | null> {
  const all = await loadAllMergedAgents(db);
  const found = all.find((a) => a.slug === slug) ?? null;
  if (!found) return null;
  const foundScope = found.scope ?? 'org';
  const foundStatus = found.publishStatus ?? 'published';
  if (!viewer) return found;
  if (viewer.audienceMode === 'shared') {
    return foundScope === 'org' && foundStatus === 'published' ? found : null;
  }
  if (viewer.isAdmin) {
    if (foundScope === 'org' || foundStatus === 'pending_review') return found;
    return found.ownerUserId === viewer.userId ? found : null;
  }
  if (foundScope === 'org' && foundStatus === 'published') return found;
  return viewer.userId && found.ownerUserId === viewer.userId ? found : null;
}

export async function validateAiAgentForCaller(
  db: QueryableDb,
  rawSlug: string,
  callerAppId: AiCallerId,
  context?: { actorUserId?: string | null; audienceMode?: 'private' | 'shared' }
): Promise<
  | { ok: true; agent: AiAgentDefinition }
  | { ok: false; status: number; code: string; message: string }
> {
  const canonicalSlug = rawSlug.trim() === 'default' ? 'swhi-assistant' : rawSlug.trim();
  const agent = await getAiAgentBySlug(db, canonicalSlug);
  if (!agent) {
    return {
      ok: false,
      status: 404,
      code: 'AI_AGENT_NOT_FOUND',
      message: `未找到智能体「${canonicalSlug}」`,
    };
  }
  if (!agent.enabled) {
    return {
      ok: false,
      status: 403,
      code: 'AI_AGENT_DISABLED',
      message: `智能体「${agent.name}」当前已停用`,
    };
  }
  const agentScope = agent.scope ?? 'org';
  const agentStatus = agent.publishStatus ?? 'published';
  if (context?.audienceMode === 'shared' && (agentScope !== 'org' || agentStatus !== 'published')) {
    return {
      ok: false,
      status: 403,
      code: 'AI_AGENT_GROUP_FORBIDDEN',
      message: `智能体「${agent.name}」尚未发布为组织级，不可在多人共享群聊中调用`,
    };
  }
  if (agentScope === 'personal') {
    if (!context?.actorUserId || agent.ownerUserId !== context.actorUserId) {
      return {
        ok: false,
        status: 403,
        code: 'AI_AGENT_PRIVATE_ONLY',
        message: `个人级智能体「${agent.name}」仅创建者本人可调用`,
      };
    }
  } else if (
    agentStatus !== 'published' &&
    (!context?.actorUserId || agent.ownerUserId !== context.actorUserId)
  ) {
    return {
      ok: false,
      status: 403,
      code: 'AI_AGENT_UNPUBLISHED',
      message: `智能体「${agent.name}」尚未正式发布`,
    };
  }
  if (agent.allowedAppIds.length > 0 && !agent.allowedAppIds.includes(callerAppId)) {
    return {
      ok: false,
      status: 403,
      code: 'AI_AGENT_FORBIDDEN',
      message: `智能体「${agent.name}」未授权在当前入口（${callerAppId}）调用`,
    };
  }
  return { ok: true, agent };
}

export async function assertValidSkillBindingsForScope(
  db: QueryableDb,
  skillSlugs: readonly string[],
  targetScope: AiGovernanceScope,
  ownerUserId: string | null
): Promise<void> {
  for (const skillSlug of skillSlugs) {
    const skill = await getAiSkillBySlug(db, skillSlug);
    if (!skill) {
      throw Object.assign(new Error(`挂载的 Skill「${skillSlug}」不存在`), {
        statusCode: 400,
        code: 'SKILL_NOT_FOUND',
      });
    }
    if (targetScope === 'org' && (skill.scope !== 'org' || skill.publishStatus !== 'published')) {
      throw Object.assign(
        new Error(`组织级智能体不可挂载个人级或未发布 Skill「${skill.name}」，请先将该 Skill 升级为组织级`),
        { statusCode: 400, code: 'ORG_AGENT_PERSONAL_SKILL_FORBIDDEN' }
      );
    }
    if (targetScope === 'personal' && skill.scope === 'personal' && skill.ownerUserId !== ownerUserId) {
      throw Object.assign(new Error(`无权挂载他人的个人级 Skill「${skillSlug}」`), {
        statusCode: 403,
        code: 'FORBIDDEN',
      });
    }
  }
}

export async function upsertAiAgent(
  db: QueryableDb,
  input: AiUpsertAgent,
  options?: {
    config?: Pick<AiApiConfig, 'definitionsStorageDir'>;
    actor?: GovernanceActor & { targetScope: AiGovernanceScope };
  }
): Promise<AiAgentDefinition> {
  const actor = options?.actor ?? {
    userId: 'system-admin',
    login: 'admin',
    isAdmin: true,
    targetScope: 'org' as const,
  };
  const all = await loadAllMergedAgents(db);
  const existing = all.find((a) => a.slug === input.slug) ?? null;

  if (existing?.builtIn) {
    const candidateSha = computeAgentContentSha256({
      slug: input.slug,
      name: input.name,
      description: input.description,
      category: input.category,
      role: input.role,
      systemPrompt: input.systemPrompt,
      allowedAppIds: input.allowedAppIds,
      toolPolicy: input.toolPolicy ?? 'all_authorized',
      allowedToolIds: input.allowedToolIds ?? [],
      skillSlugs: input.skillSlugs ?? [],
      allowedChildAgentSlugs: input.allowedChildAgentSlugs ?? [],
      maxDelegationDepth: input.maxDelegationDepth ?? 0,
      deliverables: input.deliverables ?? [],
      starters: input.starters ?? [],
    });
    if (!actor.isAdmin || candidateSha !== existing.contentSha256) {
      throw Object.assign(new Error('系统内置智能体定义为只读，请点击「复制为自定义」后修改'), {
        statusCode: 400,
        code: 'BUILTIN_AGENT_READONLY',
      });
    }
    await db.query(
      `INSERT INTO ai_agents (
         id, slug, name, description, category, role, system_prompt,
         allowed_app_ids, tool_policy, allowed_tool_ids, deliverables, starters,
         enabled, built_in, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10::jsonb, $11::jsonb, $12::jsonb, $13, true, now())
       ON CONFLICT (slug) DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now()`,
      [
        existing.id,
        existing.slug,
        existing.name,
        existing.description,
        existing.category,
        existing.role,
        existing.systemPrompt,
        JSON.stringify(existing.allowedAppIds),
        existing.toolPolicy,
        JSON.stringify(existing.allowedToolIds),
        JSON.stringify(existing.deliverables),
        JSON.stringify(existing.starters),
        input.enabled,
      ]
    );
    return { ...existing, enabled: input.enabled };
  }

  const scope: AiGovernanceScope = existing
    ? (existing.scope ?? 'org')
    : actor.isAdmin && actor.targetScope === 'org'
      ? 'org'
      : 'personal';
  if (scope === 'org' && !actor.isAdmin) {
    throw Object.assign(new Error('仅管理员可直接创建或编辑组织级智能体'), {
      statusCode: 403,
      code: 'FORBIDDEN',
    });
  }
  if (existing && existing.scope === 'personal' && existing.ownerUserId !== actor.userId && !actor.isAdmin) {
    throw Object.assign(new Error('无权修改他人的个人级智能体'), {
      statusCode: 403,
      code: 'FORBIDDEN',
    });
  }

  const ownerUserId = scope === 'personal' ? (existing?.ownerUserId ?? actor.userId) : null;
  const ownerLogin = scope === 'personal' ? (existing?.ownerLogin ?? actor.login) : null;
  const skillSlugs = [...new Set(input.skillSlugs ?? [])];
  await assertValidSkillBindingsForScope(db, skillSlugs, scope, ownerUserId);

  const publishStatus: AiPublishStatus =
    scope === 'org'
      ? (input.publishStatus ?? 'published')
      : input.publishStatus === 'pending_review'
        ? 'pending_review'
        : (existing?.publishStatus === 'pending_review' ? 'pending_review' : 'draft');

  const contentSha256 = computeAgentContentSha256({
    slug: input.slug,
    name: input.name,
    description: input.description,
    category: input.category,
    role: input.role,
    systemPrompt: input.systemPrompt,
    allowedAppIds: input.allowedAppIds,
    toolPolicy: input.toolPolicy ?? 'all_authorized',
    allowedToolIds: input.allowedToolIds ?? [],
    skillSlugs,
    allowedChildAgentSlugs: input.allowedChildAgentSlugs ?? [],
    maxDelegationDepth: input.maxDelegationDepth ?? 0,
    deliverables: input.deliverables ?? [],
    starters: input.starters ?? [],
  });
  const contentChanged = !existing || (existing.contentSha256 ?? '') !== contentSha256;
  const existingVer = existing?.currentVersion ?? 1;
  const nextVersion = !existing ? 1 : contentChanged ? existingVer + 1 : existingVer;
  const id = existing?.id ?? randomUUID();

  const candidateAgent: AiAgentDefinition = {
    id,
    slug: input.slug,
    name: input.name,
    description: input.description,
    category: input.category,
    role: input.role,
    systemPrompt: input.systemPrompt,
    scope,
    ownerUserId,
    ownerLogin,
    publishStatus,
    allowedAppIds: input.allowedAppIds,
    toolPolicy: input.toolPolicy ?? 'all_authorized',
    allowedToolIds: input.allowedToolIds ?? [],
    skillSlugs,
    allowedChildAgentSlugs: input.allowedChildAgentSlugs ?? [],
    maxDelegationDepth: input.maxDelegationDepth ?? 0,
    deliverables: input.deliverables ?? [],
    starters: input.starters ?? [],
    currentVersion: nextVersion,
    contentSha256,
    enabled: input.enabled,
    builtIn: false,
    updatedAt: new Date().toISOString(),
  };
  const storageRelPath = await writeImmutableAgentSnapshotToDisk(options?.config, candidateAgent);

  const { rows } = await db.query<AgentRow>(
    `INSERT INTO ai_agents (
       id, slug, name, description, category, role, system_prompt,
       scope, owner_user_id, owner_login, publish_status,
       allowed_app_ids, tool_policy, allowed_tool_ids,
       skill_slugs, allowed_child_agent_slugs, max_delegation_depth,
       deliverables, starters, current_version, content_sha256, storage_rel_path,
       enabled, built_in, updated_at
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
       $12::jsonb, $13, $14::jsonb, $15::jsonb, $16::jsonb, $17,
       $18::jsonb, $19::jsonb, $20, $21, $22, $23, false, now()
     )
     ON CONFLICT (slug) DO UPDATE SET
       name = EXCLUDED.name, description = EXCLUDED.description,
       category = EXCLUDED.category, role = EXCLUDED.role,
       system_prompt = EXCLUDED.system_prompt, publish_status = EXCLUDED.publish_status,
       allowed_app_ids = EXCLUDED.allowed_app_ids, tool_policy = EXCLUDED.tool_policy,
       allowed_tool_ids = EXCLUDED.allowed_tool_ids, skill_slugs = EXCLUDED.skill_slugs,
       allowed_child_agent_slugs = EXCLUDED.allowed_child_agent_slugs,
       max_delegation_depth = EXCLUDED.max_delegation_depth,
       deliverables = EXCLUDED.deliverables, starters = EXCLUDED.starters,
       current_version = EXCLUDED.current_version, content_sha256 = EXCLUDED.content_sha256,
       storage_rel_path = EXCLUDED.storage_rel_path, enabled = EXCLUDED.enabled,
       updated_at = now()
     RETURNING id, slug, name, description, category, role, system_prompt,
               scope, owner_user_id, owner_login, publish_status,
               allowed_app_ids, tool_policy, allowed_tool_ids,
               skill_slugs, allowed_child_agent_slugs, max_delegation_depth,
               deliverables, starters, current_version, content_sha256,
               enabled, built_in, updated_at`,
    [
      id,
      input.slug,
      input.name,
      input.description,
      input.category,
      input.role,
      input.systemPrompt,
      scope,
      ownerUserId,
      ownerLogin,
      publishStatus,
      JSON.stringify(input.allowedAppIds),
      input.toolPolicy ?? 'all_authorized',
      JSON.stringify(input.allowedToolIds ?? []),
      JSON.stringify(skillSlugs),
      JSON.stringify(input.allowedChildAgentSlugs ?? []),
      input.maxDelegationDepth ?? 0,
      JSON.stringify(input.deliverables ?? []),
      JSON.stringify(input.starters ?? []),
      nextVersion,
      contentSha256,
      storageRelPath,
      input.enabled,
    ]
  );

  const saved = rowToCustomAgent(rows[0]!);
  if (contentChanged) {
    await db.query(
      `INSERT INTO ai_agent_versions (
         id, agent_id, slug, version, snapshot, content_sha256, summary,
         storage_rel_path, created_by_user_id, created_by_login
       ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10)`,
      [
        randomUUID(),
        saved.id,
        saved.slug,
        nextVersion,
        JSON.stringify(saved),
        contentSha256,
        existing ? `更新至 v${nextVersion}` : '初始创建 v1',
        storageRelPath,
        actor.userId,
        actor.login,
      ]
    );
  }
  return saved;
}

export async function deleteAiAgent(
  db: QueryableDb,
  slug: string,
  actor?: GovernanceActor
): Promise<'deleted' | 'builtin' | 'not_found' | 'forbidden'> {
  const existing = await getAiAgentBySlug(db, slug);
  if (!existing) return 'not_found';
  if (existing.builtIn) return 'builtin';
  if (actor) {
    if (existing.scope === 'org' && !actor.isAdmin) return 'forbidden';
    if (existing.scope === 'personal' && existing.ownerUserId !== actor.userId && !actor.isAdmin) {
      return 'forbidden';
    }
  }
  await db.query(`DELETE FROM ai_agents WHERE slug = $1 AND built_in = false`, [slug]);
  return 'deleted';
}
