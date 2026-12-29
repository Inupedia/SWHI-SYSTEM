import type { QueryableDb } from '@swhi/service-kit';
import type {
  AiExportSkillMarkdownResponse,
  AiGovernanceScope,
  AiImportSkillMarkdown,
  AiPublishStatus,
  AiSkillDefinition,
  AiSkillReferenceFile,
  AiVersionSnapshotItem,
  AppAiToolId,
} from '@swhi/system-contracts';
import type { AiApiConfig } from '../config/env.js';
import { parseSkillMarkdown, renderSkillMarkdown } from './markdown.js';
import {
  loadBuiltinSkillsFromDisk,
  writeImmutableSkillSnapshotToDisk,
} from './snapshot-fs.js';
import {
  getAiSkillBySlug,
  rowToSkill,
  upsertAiSkill,
  type GovernanceActor,
  type SkillRow,
} from './store.js';

interface SkillVersionRow {
  version: number;
  snapshot: unknown;
  content_sha256: string;
  summary: string;
  created_by_login: string | null;
  created_at: Date | string;
}

export async function importAiSkillFromMarkdown(
  db: QueryableDb,
  config: Pick<AiApiConfig, 'definitionsStorageDir'> | undefined,
  input: AiImportSkillMarkdown,
  actor: GovernanceActor & { targetScope: AiGovernanceScope }
): Promise<AiSkillDefinition> {
  const parsed = parseSkillMarkdown(input.skillMarkdown, {
    slug: input.slugOverride,
    name: input.nameOverride,
  });
  return upsertAiSkill(
    db,
    config,
    {
      slug: parsed.slug,
      name: parsed.name,
      description: parsed.description,
      declaredTools: parsed.declaredTools,
      instructionsMarkdown: parsed.instructionsMarkdown,
      references: input.references ?? [],
      enabled: input.enabled,
    },
    actor
  );
}

export async function exportAiSkillToMarkdown(
  db: QueryableDb,
  slug: string,
  viewer: { userId: string; isAdmin: boolean }
): Promise<AiExportSkillMarkdownResponse | null> {
  const skill = await getAiSkillBySlug(db, slug, viewer);
  if (!skill) return null;
  return {
    slug: skill.slug,
    filename: `${skill.slug}.SKILL.md`,
    skillMarkdown: renderSkillMarkdown(skill),
    references: skill.references,
    version: skill.currentVersion,
    contentSha256: skill.contentSha256,
  };
}

export async function listAiSkillVersions(
  db: QueryableDb,
  slug: string
): Promise<AiVersionSnapshotItem[]> {
  const { rows } = await db.query<SkillVersionRow>(
    `SELECT version, snapshot, content_sha256, summary, created_by_login, created_at
     FROM ai_skill_versions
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
  const builtin = loadBuiltinSkillsFromDisk().find((s) => s.slug === slug);
  if (!builtin) return [];
  return [
    {
      version: 1,
      contentSha256: builtin.contentSha256,
      summary: '仓库内置只读基线 v1',
      createdByLogin: 'system',
      createdAt: builtin.updatedAt,
    },
  ];
}

export async function rollbackAiSkillVersion(
  db: QueryableDb,
  config: Pick<AiApiConfig, 'definitionsStorageDir'> | undefined,
  slug: string,
  targetVersion: number,
  actor: GovernanceActor
): Promise<AiSkillDefinition> {
  const existing = await getAiSkillBySlug(db, slug, { userId: actor.userId, isAdmin: actor.isAdmin });
  if (!existing) {
    throw Object.assign(new Error('未找到指定 Skill'), { statusCode: 404, code: 'SKILL_NOT_FOUND' });
  }
  if (existing.builtIn) {
    throw Object.assign(new Error('系统内置 Skill 不可回滚'), {
      statusCode: 400,
      code: 'BUILTIN_SKILL_READONLY',
    });
  }
  const { rows } = await db.query<SkillVersionRow>(
    `SELECT version, snapshot, content_sha256, summary, created_by_login, created_at
     FROM ai_skill_versions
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
  const snap = target.snapshot as {
    name: string;
    description: string;
    declaredTools: AppAiToolId[];
    instructionsMarkdown: string;
    references: AiSkillReferenceFile[];
  };
  return upsertAiSkill(
    db,
    config,
    {
      slug,
      name: snap.name,
      description: snap.description,
      declaredTools: snap.declaredTools ?? [],
      instructionsMarkdown: snap.instructionsMarkdown,
      references: snap.references ?? [],
      enabled: existing.enabled,
      publishStatus: existing.publishStatus,
    },
    { ...actor, targetScope: existing.scope }
  );
}

export async function decideAiSkillPromotion(
  db: QueryableDb,
  config: Pick<AiApiConfig, 'definitionsStorageDir'> | undefined,
  slug: string,
  decision: 'approve' | 'reject',
  adminActor: GovernanceActor
): Promise<AiSkillDefinition> {
  if (!adminActor.isAdmin) {
    throw Object.assign(new Error('仅管理员可审批组织级升级'), { statusCode: 403, code: 'FORBIDDEN' });
  }
  const existing = await getAiSkillBySlug(db, slug, { userId: adminActor.userId, isAdmin: true });
  if (!existing || existing.builtIn) {
    throw Object.assign(new Error('未找到待审批的自定义 Skill'), {
      statusCode: 404,
      code: 'SKILL_NOT_FOUND',
    });
  }
  const nextScope: AiGovernanceScope = decision === 'approve' ? 'org' : existing.scope;
  const nextStatus: AiPublishStatus = decision === 'approve' ? 'published' : 'draft';
  const relPath =
    decision === 'approve'
      ? await writeImmutableSkillSnapshotToDisk(config, {
          slug: existing.slug,
          scope: 'org',
          version: existing.currentVersion,
          name: existing.name,
          description: existing.description,
          declaredTools: existing.declaredTools,
          instructionsMarkdown: existing.instructionsMarkdown,
          references: existing.references,
        })
      : null;

  const { rows } = await db.query<SkillRow>(
    `UPDATE ai_skills
     SET scope = $2,
         publish_status = $3,
         storage_rel_path = COALESCE($4, storage_rel_path),
         updated_at = now()
     WHERE slug = $1
     RETURNING id, slug, name, description, scope, owner_user_id, owner_login, publish_status,
               declared_tools, instructions_markdown, reference_files, current_version,
               content_sha256, storage_rel_path, enabled, built_in, updated_at`,
    [slug, nextScope, nextStatus, relPath]
  );
  return rowToSkill(rows[0]!);
}
