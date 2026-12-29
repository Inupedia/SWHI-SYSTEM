import { randomUUID } from 'node:crypto';
import type { QueryableDb } from '@swhi/service-kit';
import {
  AiSkillReferenceFileSchema,
  AppAiToolIdSchema,
  type AiGovernanceScope,
  type AiPublishStatus,
  type AiSkillDefinition,
  type AiSkillReferenceFile,
  type AiUpsertSkill,
  type AppAiToolId,
} from '@swhi/system-contracts';
import type { AiApiConfig } from '../config/env.js';
import { computeSkillContentSha256 } from './markdown.js';
import {
  loadBuiltinSkillsFromDisk,
  writeImmutableSkillSnapshotToDisk,
} from './snapshot-fs.js';

export interface SkillRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  scope: AiGovernanceScope;
  owner_user_id: string | null;
  owner_login: string | null;
  publish_status: AiPublishStatus;
  declared_tools: unknown;
  instructions_markdown: string;
  reference_files: unknown;
  current_version: number;
  content_sha256: string;
  storage_rel_path: string | null;
  enabled: boolean;
  built_in: boolean;
  updated_at: Date | string;
}

export interface GovernanceActor {
  userId: string;
  login: string;
  isAdmin: boolean;
}

function parseDeclaredTools(raw: unknown): AppAiToolId[] {
  if (!Array.isArray(raw)) return [];
  const out: AppAiToolId[] = [];
  for (const item of raw) {
    const res = AppAiToolIdSchema.safeParse(item);
    if (res.success) out.push(res.data);
  }
  return out;
}

function parseReferences(raw: unknown): AiSkillReferenceFile[] {
  if (!Array.isArray(raw)) return [];
  const out: AiSkillReferenceFile[] = [];
  for (const item of raw) {
    const res = AiSkillReferenceFileSchema.safeParse(item);
    if (res.success) out.push(res.data);
  }
  return out;
}

export function rowToSkill(row: SkillRow): AiSkillDefinition {
  const declaredTools = parseDeclaredTools(row.declared_tools);
  const references = parseReferences(row.reference_files);
  const contentSha256 =
    row.content_sha256 ||
    computeSkillContentSha256({
      slug: row.slug,
      name: row.name,
      description: row.description,
      declaredTools,
      instructionsMarkdown: row.instructions_markdown,
      references,
    });
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    scope: row.scope === 'personal' ? 'personal' : 'org',
    ownerUserId: row.owner_user_id ?? null,
    ownerLogin: row.owner_login ?? null,
    publishStatus:
      row.publish_status === 'draft' || row.publish_status === 'pending_review'
        ? row.publish_status
        : 'published',
    declaredTools,
    instructionsMarkdown: row.instructions_markdown,
    references,
    currentVersion: Math.max(1, Number(row.current_version ?? 1) || 1),
    contentSha256,
    enabled: Boolean(row.enabled),
    builtIn: Boolean(row.built_in),
    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : new Date(row.updated_at).toISOString(),
  };
}

export async function loadAllMergedSkills(db: QueryableDb): Promise<AiSkillDefinition[]> {
  const builtins = loadBuiltinSkillsFromDisk();
  const bySlug = new Map<string, AiSkillDefinition>(
    builtins.map((item) => [item.slug, { ...item, references: [...item.references] }])
  );
  const { rows } = await db.query<SkillRow>(
    `SELECT id, slug, name, description, scope, owner_user_id, owner_login, publish_status,
            declared_tools, instructions_markdown, reference_files, current_version,
            content_sha256, storage_rel_path, enabled, built_in, updated_at
     FROM ai_skills
     ORDER BY built_in DESC, slug ASC`
  );
  for (const row of rows) {
    const builtin = bySlug.get(row.slug);
    if (builtin?.builtIn) {
      bySlug.set(row.slug, { ...builtin, enabled: Boolean(row.enabled) });
    } else {
      bySlug.set(row.slug, rowToSkill(row));
    }
  }
  return Array.from(bySlug.values());
}

export async function listAiSkills(
  db: QueryableDb,
  options?: {
    viewerUserId?: string | null;
    isAdminView?: boolean;
    includeDisabled?: boolean;
    audienceMode?: 'private' | 'shared';
  }
): Promise<AiSkillDefinition[]> {
  const all = await loadAllMergedSkills(db);
  return all.filter((skill) => {
    if (!options?.includeDisabled && !skill.enabled) return false;
    if (options?.audienceMode === 'shared') {
      return skill.scope === 'org' && skill.publishStatus === 'published';
    }
    if (options?.isAdminView) {
      if (skill.scope === 'org') return true;
      if (skill.publishStatus === 'pending_review') return true;
      return Boolean(options.viewerUserId && skill.ownerUserId === options.viewerUserId);
    }
    if (skill.scope === 'org' && skill.publishStatus === 'published') return true;
    return Boolean(options?.viewerUserId && skill.ownerUserId === options.viewerUserId);
  });
}

export async function getAiSkillBySlug(
  db: QueryableDb,
  slug: string,
  viewer?: { userId?: string | null; isAdmin?: boolean; audienceMode?: 'private' | 'shared' }
): Promise<AiSkillDefinition | null> {
  const all = await loadAllMergedSkills(db);
  const found = all.find((s) => s.slug === slug) ?? null;
  if (!found) return null;
  if (!viewer) return found;
  if (viewer.audienceMode === 'shared') {
    return found.scope === 'org' && found.publishStatus === 'published' ? found : null;
  }
  if (viewer.isAdmin) {
    if (found.scope === 'org' || found.publishStatus === 'pending_review') return found;
    return found.ownerUserId === viewer.userId ? found : null;
  }
  if (found.scope === 'org' && found.publishStatus === 'published') return found;
  return viewer.userId && found.ownerUserId === viewer.userId ? found : null;
}

export async function upsertAiSkill(
  db: QueryableDb,
  config: Pick<AiApiConfig, 'definitionsStorageDir'> | undefined,
  input: AiUpsertSkill,
  actor: GovernanceActor & { targetScope: AiGovernanceScope }
): Promise<AiSkillDefinition> {
  const all = await loadAllMergedSkills(db);
  const existing = all.find((s) => s.slug === input.slug) ?? null;

  if (existing?.builtIn) {
    const candidateHash = computeSkillContentSha256({
      slug: input.slug,
      name: input.name,
      description: input.description,
      declaredTools: input.declaredTools,
      instructionsMarkdown: input.instructionsMarkdown,
      references: input.references,
    });
    if (candidateHash !== existing.contentSha256 || !actor.isAdmin) {
      throw Object.assign(
        new Error('系统内置 Skill 为只读文件，请复制为自定义 Skill 后修改'),
        { statusCode: 400, code: 'BUILTIN_SKILL_READONLY' }
      );
    }
    await db.query(
      `INSERT INTO ai_skills (
         id, slug, name, description, scope, publish_status, declared_tools,
         instructions_markdown, reference_files, current_version, content_sha256,
         enabled, built_in, updated_at
       ) VALUES ($1, $2, $3, $4, 'org', 'published', $5::jsonb, $6, $7::jsonb, 1, $8, $9, true, now())
       ON CONFLICT (slug) DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now()`,
      [
        existing.id,
        existing.slug,
        existing.name,
        existing.description,
        JSON.stringify(existing.declaredTools),
        existing.instructionsMarkdown,
        JSON.stringify(existing.references),
        existing.contentSha256,
        input.enabled,
      ]
    );
    return { ...existing, enabled: input.enabled };
  }

  const scope: AiGovernanceScope = existing
    ? existing.scope
    : actor.isAdmin && actor.targetScope === 'org'
      ? 'org'
      : 'personal';

  if (scope === 'org' && !actor.isAdmin) {
    throw Object.assign(new Error('仅管理员可直接编辑组织级 Skill'), {
      statusCode: 403,
      code: 'FORBIDDEN',
    });
  }
  if (existing && existing.scope === 'personal' && existing.ownerUserId !== actor.userId && !actor.isAdmin) {
    throw Object.assign(new Error('无权修改他人的个人级 Skill'), {
      statusCode: 403,
      code: 'FORBIDDEN',
    });
  }

  const ownerUserId = scope === 'personal' ? (existing?.ownerUserId ?? actor.userId) : null;
  const ownerLogin = scope === 'personal' ? (existing?.ownerLogin ?? actor.login) : null;
  const publishStatus: AiPublishStatus =
    scope === 'org'
      ? (input.publishStatus ?? 'published')
      : input.publishStatus === 'pending_review'
        ? 'pending_review'
        : (existing?.publishStatus === 'pending_review' ? 'pending_review' : 'draft');

  const contentSha256 = computeSkillContentSha256(input);
  const contentChanged = !existing || existing.contentSha256 !== contentSha256;
  const nextVersion = !existing ? 1 : contentChanged ? existing.currentVersion + 1 : existing.currentVersion;
  const id = existing?.id ?? randomUUID();

  const storageRelPath = await writeImmutableSkillSnapshotToDisk(config, {
    slug: input.slug,
    scope,
    version: nextVersion,
    name: input.name,
    description: input.description,
    declaredTools: input.declaredTools,
    instructionsMarkdown: input.instructionsMarkdown,
    references: input.references,
  });

  const { rows } = await db.query<SkillRow>(
    `INSERT INTO ai_skills (
       id, slug, name, description, scope, owner_user_id, owner_login, publish_status,
       declared_tools, instructions_markdown, reference_files, current_version,
       content_sha256, storage_rel_path, enabled, built_in, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11::jsonb, $12, $13, $14, $15, false, now())
     ON CONFLICT (slug) DO UPDATE SET
       name = EXCLUDED.name,
       description = EXCLUDED.description,
       publish_status = EXCLUDED.publish_status,
       declared_tools = EXCLUDED.declared_tools,
       instructions_markdown = EXCLUDED.instructions_markdown,
       reference_files = EXCLUDED.reference_files,
       current_version = EXCLUDED.current_version,
       content_sha256 = EXCLUDED.content_sha256,
       storage_rel_path = EXCLUDED.storage_rel_path,
       enabled = EXCLUDED.enabled,
       updated_at = now()
     RETURNING id, slug, name, description, scope, owner_user_id, owner_login, publish_status,
               declared_tools, instructions_markdown, reference_files, current_version,
               content_sha256, storage_rel_path, enabled, built_in, updated_at`,
    [
      id,
      input.slug,
      input.name,
      input.description,
      scope,
      ownerUserId,
      ownerLogin,
      publishStatus,
      JSON.stringify(input.declaredTools),
      input.instructionsMarkdown,
      JSON.stringify(input.references),
      nextVersion,
      contentSha256,
      storageRelPath,
      input.enabled,
    ]
  );
  const saved = rowToSkill(rows[0]!);

  if (contentChanged) {
    await db.query(
      `INSERT INTO ai_skill_versions (
         id, skill_id, slug, version, snapshot, content_sha256, summary,
         storage_rel_path, created_by_user_id, created_by_login
       ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10)`,
      [
        randomUUID(),
        saved.id,
        saved.slug,
        nextVersion,
        JSON.stringify({
          name: saved.name,
          description: saved.description,
          declaredTools: saved.declaredTools,
          instructionsMarkdown: saved.instructionsMarkdown,
          references: saved.references,
        }),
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

export async function deleteAiSkill(
  db: QueryableDb,
  slug: string,
  actor: GovernanceActor
): Promise<'deleted' | 'builtin' | 'not_found' | 'forbidden'> {
  const all = await loadAllMergedSkills(db);
  const existing = all.find((s) => s.slug === slug);
  if (!existing) return 'not_found';
  if (existing.builtIn) return 'builtin';
  if (existing.scope === 'org' && !actor.isAdmin) return 'forbidden';
  if (existing.scope === 'personal' && existing.ownerUserId !== actor.userId && !actor.isAdmin) {
    return 'forbidden';
  }
  await db.query(`DELETE FROM ai_skills WHERE slug = $1 AND built_in = false`, [slug]);
  return 'deleted';
}
