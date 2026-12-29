import type { QueryableDb } from '@swhi/service-kit';
import {
  AiSkillReferenceFileSchema,
  AppAiToolIdSchema,
  type AiAgentDefinition,
  type AiSkillDefinition,
  type AiSkillReferenceFile,
  type AppAiToolId,
} from '@swhi/system-contracts';
import { getAiAgentBySlug } from '../agents/store.js';
import { computeSkillContentSha256 } from './markdown.js';
import {
  loadBuiltinAgentsFromDisk,
  loadBuiltinSkillsFromDisk,
} from './snapshot-fs.js';
import { getAiSkillBySlug } from './store.js';

interface VersionSnapshotRow {
  version: number;
  snapshot: unknown;
  content_sha256: string;
  created_at?: Date | string;
}

function parseDeclaredTools(raw: unknown): AppAiToolId[] {
  if (!Array.isArray(raw)) return [];
  const out: AppAiToolId[] = [];
  for (const item of raw) {
    const parsed = AppAiToolIdSchema.safeParse(item);
    if (parsed.success) out.push(parsed.data);
  }
  return out;
}

function parseReferences(raw: unknown): AiSkillReferenceFile[] {
  if (!Array.isArray(raw)) return [];
  const out: AiSkillReferenceFile[] = [];
  for (const item of raw) {
    const parsed = AiSkillReferenceFileSchema.safeParse(item);
    if (parsed.success) out.push(parsed.data);
  }
  return out;
}

/**
 * Loads an immutable historical Skill snapshot `(slug, lockedVersion)` from `ai_skill_versions`
 * (or read-only built-in disk baseline) while preserving live governance status (`enabled`,
 * `scope`, `publishStatus`, `ownerUserId`) so mid-run Skill edits never drift instructions or
 * reference files, yet revoked/unpublished governance flags still take effect on re-evaluation.
 */
export async function getLockedAiSkillSnapshot(
  db: QueryableDb,
  slug: string,
  lockedVersion?: number | null
): Promise<AiSkillDefinition | null> {
  const builtin = loadBuiltinSkillsFromDisk().find((s) => s.slug === slug);
  const live = await getAiSkillBySlug(db, slug);
  if (builtin) {
    return live ? { ...builtin, enabled: live.enabled } : builtin;
  }
  if (!live) {
    return null;
  }

  const targetVer =
    typeof lockedVersion === 'number' && Number.isFinite(lockedVersion) && lockedVersion >= 1
      ? Math.floor(lockedVersion)
      : (live.currentVersion ?? 1);

  const { rows } = await db.query<VersionSnapshotRow>(
    `SELECT version, snapshot, content_sha256, created_at
     FROM ai_skill_versions
     WHERE slug = $1 AND version = $2`,
    [slug, targetVer]
  );
  const snapRow = rows[0];
  if (snapRow && typeof snapRow.snapshot === 'object' && snapRow.snapshot !== null) {
    const snap = snapRow.snapshot as {
      name?: unknown;
      description?: unknown;
      declaredTools?: unknown;
      instructionsMarkdown?: unknown;
      references?: unknown;
    };
    const name = typeof snap.name === 'string' ? snap.name : (live?.name ?? slug);
    const description =
      typeof snap.description === 'string' ? snap.description : (live?.description ?? '');
    const declaredTools = parseDeclaredTools(snap.declaredTools);
    const instructionsMarkdown =
      typeof snap.instructionsMarkdown === 'string'
        ? snap.instructionsMarkdown
        : (live?.instructionsMarkdown ?? '');
    const references = parseReferences(snap.references);
    const contentSha256 =
      snapRow.content_sha256 ||
      computeSkillContentSha256({
        slug,
        name,
        description,
        declaredTools,
        instructionsMarkdown,
        references,
      });

    return {
      id: live?.id ?? `locked-skill-${slug}-v${targetVer}`,
      slug,
      name,
      description,
      scope: live?.scope ?? 'org',
      ownerUserId: live?.ownerUserId ?? null,
      ownerLogin: live?.ownerLogin ?? null,
      publishStatus: live?.publishStatus ?? 'published',
      declaredTools,
      instructionsMarkdown,
      references,
      currentVersion: Number(snapRow.version) || targetVer,
      contentSha256,
      enabled: live ? live.enabled : true,
      builtIn: false,
      updatedAt:
        live?.updatedAt ??
        (snapRow.created_at instanceof Date
          ? snapRow.created_at.toISOString()
          : snapRow.created_at
            ? new Date(snapRow.created_at).toISOString()
            : new Date().toISOString()),
    };
  }

  return (live.currentVersion ?? 1) === targetVer ? live : null;
}

/**
 * Loads an immutable historical Agent snapshot `(slug, lockedVersion)` from `ai_agent_versions`
 * (or read-only built-in disk preset), overlaying live governance state (`enabled`, `scope`,
 * `publishStatus`, `ownerUserId`) from `ai_agents`. Returns `null` if the custom agent was deleted.
 */
export async function getLockedAiAgentSnapshot(
  db: QueryableDb,
  slug: string,
  lockedVersion?: number | null
): Promise<AiAgentDefinition | null> {
  const canonicalSlug = slug.trim() === 'default' ? 'swhi-assistant' : slug.trim();
  const live = await getAiAgentBySlug(db, canonicalSlug);
  if (!live) {
    const builtin = loadBuiltinAgentsFromDisk().find((a) => a.slug === canonicalSlug);
    return builtin ?? null;
  }
  if (live.builtIn) {
    return live;
  }

  const targetVer =
    typeof lockedVersion === 'number' && Number.isFinite(lockedVersion) && lockedVersion >= 1
      ? Math.floor(lockedVersion)
      : (live.currentVersion ?? 1);

  const { rows } = await db.query<VersionSnapshotRow>(
    `SELECT version, snapshot, content_sha256
     FROM ai_agent_versions
     WHERE slug = $1 AND version = $2`,
    [canonicalSlug, targetVer]
  );
  const snapRow = rows[0];
  if (snapRow && typeof snapRow.snapshot === 'object' && snapRow.snapshot !== null) {
    const snap = snapRow.snapshot as Partial<AiAgentDefinition>;
    return {
      ...live,
      name: typeof snap.name === 'string' ? snap.name : live.name,
      description: typeof snap.description === 'string' ? snap.description : live.description,
      category: snap.category ?? live.category,
      role: snap.role ?? live.role,
      systemPrompt:
        typeof snap.systemPrompt === 'string' ? snap.systemPrompt : live.systemPrompt,
      allowedAppIds: Array.isArray(snap.allowedAppIds) ? snap.allowedAppIds : live.allowedAppIds,
      toolPolicy: snap.toolPolicy ?? live.toolPolicy,
      allowedToolIds: Array.isArray(snap.allowedToolIds)
        ? snap.allowedToolIds
        : live.allowedToolIds,
      skillSlugs: Array.isArray(snap.skillSlugs) ? snap.skillSlugs : (live.skillSlugs ?? []),
      allowedChildAgentSlugs: Array.isArray(snap.allowedChildAgentSlugs)
        ? snap.allowedChildAgentSlugs
        : (live.allowedChildAgentSlugs ?? []),
      maxDelegationDepth:
        typeof snap.maxDelegationDepth === 'number'
          ? snap.maxDelegationDepth
          : (live.maxDelegationDepth ?? 0),
      deliverables: Array.isArray(snap.deliverables) ? snap.deliverables : live.deliverables,
      starters: Array.isArray(snap.starters) ? snap.starters : live.starters,
      currentVersion: Number(snapRow.version) || targetVer,
      contentSha256: snapRow.content_sha256 || snap.contentSha256 || live.contentSha256,
    };
  }

  return (live.currentVersion ?? 1) === targetVer ? live : null;
}
