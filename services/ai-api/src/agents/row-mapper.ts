import type { QueryableDb } from '@swhi/service-kit';
import {
  AiAgentStarterSchema,
  AiSkillSlugSchema,
  AppAiToolIdSchema,
  type AiAgentDefinition,
  type AiAgentStarter,
  type AiAgentToolPolicy,
  type AiCallerId,
  type AiRole,
  type AppAiToolId,
} from '@swhi/system-contracts';
import {
  computeAgentContentSha256,
  loadBuiltinAgentsFromDisk,
} from '../skills/snapshot-fs.js';

export interface AgentRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: 'general' | 'engineering' | 'project' | 'document';
  role: AiRole;
  system_prompt: string;
  scope?: string | null;
  owner_user_id?: string | null;
  owner_login?: string | null;
  publish_status?: string | null;
  allowed_app_ids: unknown;
  tool_policy?: unknown;
  allowed_tool_ids?: unknown;
  skill_slugs?: unknown;
  allowed_child_agent_slugs?: unknown;
  max_delegation_depth?: number | null;
  deliverables?: unknown;
  starters?: unknown;
  current_version?: number | null;
  content_sha256?: string | null;
  enabled: boolean;
  built_in: boolean;
  updated_at: Date | string;
}

function parseToolPolicy(
  raw: unknown,
  fallback: AiAgentToolPolicy = 'all_authorized'
): AiAgentToolPolicy {
  return raw === 'allowlist' || raw === 'none' || raw === 'all_authorized' ? raw : fallback;
}

function parseJsonArray<T>(raw: unknown, itemParser: (val: unknown) => T | null): T[] {
  if (!Array.isArray(raw)) return [];
  const out: T[] = [];
  for (const item of raw) {
    const parsed = itemParser(item);
    if (parsed !== null) out.push(parsed);
  }
  return out;
}

export function rowToCustomAgent(row: AgentRow): AiAgentDefinition {
  const allowedAppIds = Array.isArray(row.allowed_app_ids)
    ? (row.allowed_app_ids.filter((x): x is AiCallerId => typeof x === 'string') as AiCallerId[])
    : [];
  const allowedToolIds = parseJsonArray<AppAiToolId>(row.allowed_tool_ids, (v) => {
    const res = AppAiToolIdSchema.safeParse(v);
    return res.success ? res.data : null;
  });
  const skillSlugs = parseJsonArray<string>(row.skill_slugs, (v) => {
    const res = AiSkillSlugSchema.safeParse(v);
    return res.success ? res.data : null;
  });
  const allowedChildAgentSlugs = parseJsonArray<string>(row.allowed_child_agent_slugs, (v) => {
    const res = AiSkillSlugSchema.safeParse(v);
    return res.success ? res.data : null;
  });
  const deliverables = parseJsonArray<string>(row.deliverables, (v) =>
    typeof v === 'string' && v.trim() ? v.trim().slice(0, 120) : null
  );
  const starters = parseJsonArray<AiAgentStarter>(row.starters, (v) => {
    const res = AiAgentStarterSchema.safeParse(v);
    return res.success ? res.data : null;
  });

  const agent: AiAgentDefinition = {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    category: row.category,
    role: row.role,
    systemPrompt: row.system_prompt,
    scope: row.scope === 'personal' ? 'personal' : 'org',
    ownerUserId: row.owner_user_id ?? null,
    ownerLogin: row.owner_login ?? null,
    publishStatus:
      row.publish_status === 'draft' || row.publish_status === 'pending_review'
        ? row.publish_status
        : 'published',
    allowedAppIds,
    toolPolicy: parseToolPolicy(row.tool_policy, 'all_authorized'),
    allowedToolIds,
    skillSlugs,
    allowedChildAgentSlugs,
    maxDelegationDepth: Math.max(0, Math.min(4, Number(row.max_delegation_depth ?? 0) || 0)),
    deliverables,
    starters,
    currentVersion: Math.max(1, Number(row.current_version ?? 1) || 1),
    contentSha256: row.content_sha256 || '',
    enabled: Boolean(row.enabled),
    builtIn: Boolean(row.built_in),
    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : new Date(row.updated_at).toISOString(),
  };
  if (!agent.contentSha256) {
    agent.contentSha256 = computeAgentContentSha256(agent);
  }
  return agent;
}

export async function loadAllMergedAgents(db: QueryableDb): Promise<AiAgentDefinition[]> {
  const builtins = loadBuiltinAgentsFromDisk();
  const bySlug = new Map<string, AiAgentDefinition>(
    builtins.map((preset) => [preset.slug, { ...preset }])
  );
  const { rows } = await db.query<AgentRow>(
    `SELECT id, slug, name, description, category, role, system_prompt,
            scope, owner_user_id, owner_login, publish_status,
            allowed_app_ids, tool_policy, allowed_tool_ids,
            skill_slugs, allowed_child_agent_slugs, max_delegation_depth,
            deliverables, starters, current_version, content_sha256,
            enabled, built_in, updated_at
     FROM ai_agents
     ORDER BY built_in DESC, slug ASC`
  );
  for (const row of rows) {
    const builtin = bySlug.get(row.slug);
    if (builtin?.builtIn) {
      bySlug.set(row.slug, { ...builtin, enabled: Boolean(row.enabled) });
    } else {
      bySlug.set(row.slug, rowToCustomAgent(row));
    }
  }
  return Array.from(bySlug.values());
}
