import type { QueryableDb } from '@swhi/service-kit';
import type {
  AiAgentDefinition,
  AiGovernanceScope,
  AiPublishStatus,
  AiVersionSnapshotItem,
} from '@swhi/system-contracts';
import type { AiApiConfig } from '../config/env.js';
import {
  loadBuiltinAgentsFromDisk,
  writeImmutableAgentSnapshotToDisk,
} from '../skills/snapshot-fs.js';
import type { GovernanceActor } from '../skills/store.js';
import {
  rowToCustomAgent,
  type AgentRow,
} from './row-mapper.js';
import {
  assertValidSkillBindingsForScope,
  getAiAgentBySlug,
  upsertAiAgent,
} from './store.js';

interface AgentVersionRow {
  version: number;
  snapshot: unknown;
  content_sha256: string;
  summary: string;
  created_by_login: string | null;
  created_at: Date | string;
}

export async function listAiAgentVersions(
  db: QueryableDb,
  slug: string
): Promise<AiVersionSnapshotItem[]> {
  const { rows } = await db.query<AgentVersionRow>(
    `SELECT version, snapshot, content_sha256, summary, created_by_login, created_at
     FROM ai_agent_versions
     WHERE slug = $1
     ORDER BY version DESC`,
    [slug]
  );
  if (rows.length > 0) {
    return rows.map((r) => ({
      version: Number(r.version),
      contentSha256: r.content_sha256,
      summary: r.summary,
      createdByLogin: r.created_by_login ?? null,
      createdAt:
        r.created_at instanceof Date
          ? r.created_at.toISOString()
          : new Date(r.created_at).toISOString(),
    }));
  }
  const builtin = loadBuiltinAgentsFromDisk().find((a) => a.slug === slug);
  if (!builtin) return [];
  return [
    {
      version: 1,
      contentSha256: builtin.contentSha256 ?? '',
      summary: '仓库内置只读预设 v1',
      createdByLogin: 'system',
      createdAt: builtin.updatedAt,
    },
  ];
}

export async function rollbackAiAgentVersion(
  db: QueryableDb,
  config: Pick<AiApiConfig, 'definitionsStorageDir'> | undefined,
  slug: string,
  targetVersion: number,
  actor: GovernanceActor
): Promise<AiAgentDefinition> {
  const existing = await getAiAgentBySlug(db, slug, { userId: actor.userId, isAdmin: actor.isAdmin });
  if (!existing) {
    throw Object.assign(new Error('未找到指定智能体'), { statusCode: 404, code: 'AGENT_NOT_FOUND' });
  }
  if (existing.builtIn) {
    throw Object.assign(new Error('系统内置智能体不可回滚'), {
      statusCode: 400,
      code: 'BUILTIN_AGENT_READONLY',
    });
  }
  const { rows } = await db.query<AgentVersionRow>(
    `SELECT version, snapshot, content_sha256, summary, created_by_login, created_at
     FROM ai_agent_versions
     WHERE slug = $1 AND version = $2`,
    [slug, targetVersion]
  );
  const target = rows[0];
  if (!target || typeof target.snapshot !== 'object' || !target.snapshot) {
    throw Object.assign(new Error(`未找到历史版本 v${targetVersion}`), {
      statusCode: 404,
      code: 'VERSION_NOT_FOUND',
    });
  }
  const snap = target.snapshot as AiAgentDefinition;
  return upsertAiAgent(
    db,
    {
      slug,
      name: snap.name,
      description: snap.description,
      category: snap.category,
      role: snap.role,
      systemPrompt: snap.systemPrompt,
      allowedAppIds: snap.allowedAppIds,
      toolPolicy: snap.toolPolicy,
      allowedToolIds: snap.allowedToolIds,
      skillSlugs: snap.skillSlugs ?? [],
      allowedChildAgentSlugs: snap.allowedChildAgentSlugs ?? [],
      maxDelegationDepth: snap.maxDelegationDepth ?? 0,
      deliverables: snap.deliverables ?? [],
      starters: snap.starters ?? [],
      publishStatus: existing.publishStatus ?? 'published',
      enabled: existing.enabled,
    },
    { config, actor: { ...actor, targetScope: existing.scope ?? 'org' } }
  );
}

export async function decideAiAgentPromotion(
  db: QueryableDb,
  config: Pick<AiApiConfig, 'definitionsStorageDir'> | undefined,
  slug: string,
  decision: 'approve' | 'reject',
  adminActor: GovernanceActor
): Promise<AiAgentDefinition> {
  if (!adminActor.isAdmin) {
    throw Object.assign(new Error('仅管理员可审批组织级智能体发布'), {
      statusCode: 403,
      code: 'FORBIDDEN',
    });
  }
  const existing = await getAiAgentBySlug(db, slug, { userId: adminActor.userId, isAdmin: true });
  if (!existing || existing.builtIn) {
    throw Object.assign(new Error('未找到待审批的自定义智能体'), {
      statusCode: 404,
      code: 'AGENT_NOT_FOUND',
    });
  }
  if (decision === 'approve') {
    await assertValidSkillBindingsForScope(db, existing.skillSlugs ?? [], 'org', null);
  }
  const nextScope: AiGovernanceScope = decision === 'approve' ? 'org' : (existing.scope ?? 'personal');
  const nextStatus: AiPublishStatus = decision === 'approve' ? 'published' : 'draft';
  const relPath =
    decision === 'approve'
      ? await writeImmutableAgentSnapshotToDisk(config, {
          ...existing,
          scope: 'org',
          publishStatus: 'published',
        })
      : null;

  const { rows } = await db.query<AgentRow>(
    `UPDATE ai_agents
     SET scope = $2,
         publish_status = $3,
         storage_rel_path = COALESCE($4, storage_rel_path),
         updated_at = now()
     WHERE slug = $1
     RETURNING id, slug, name, description, category, role, system_prompt,
               scope, owner_user_id, owner_login, publish_status,
               allowed_app_ids, tool_policy, allowed_tool_ids,
               skill_slugs, allowed_child_agent_slugs, max_delegation_depth,
               deliverables, starters, current_version, content_sha256,
               enabled, built_in, updated_at`,
    [slug, nextScope, nextStatus, relPath]
  );
  return rowToCustomAgent(rows[0]!);
}
