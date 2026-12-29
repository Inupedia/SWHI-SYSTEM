import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AiAgentDefinitionSchema,
  type AiAgentDefinition,
  type AiGovernanceScope,
  type AiSkillDefinition,
  type AiSkillReferenceFile,
} from '@swhi/system-contracts';
import type { AiApiConfig } from '../config/env.js';
import {
  computeSkillContentSha256,
  parseSkillMarkdown,
  renderSkillMarkdown,
} from './markdown.js';

const PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..'
);
const BUILTIN_SKILLS_DIR = path.join(PACKAGE_ROOT, 'skills');
const BUILTIN_AGENTS_DIR = path.join(PACKAGE_ROOT, 'agents');

let cachedBuiltinSkills: readonly AiSkillDefinition[] | null = null;
let cachedBuiltinAgents: readonly AiAgentDefinition[] | null = null;

function deterministicBuiltinUuid(namespace: 'skill' | 'agent', slug: string): string {
  const hex = createHash('sha256').update(`swhi-builtin:${namespace}:${slug}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function walkRelativeFiles(baseDir: string, currentRel = ''): AiSkillReferenceFile[] {
  const target = currentRel ? path.join(baseDir, currentRel) : baseDir;
  if (!fs.existsSync(target)) return [];
  const out: AiSkillReferenceFile[] = [];
  for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const rel = currentRel ? `${currentRel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      out.push(...walkRelativeFiles(baseDir, rel));
    } else if (entry.isFile()) {
      out.push({
        path: rel,
        content: fs.readFileSync(path.join(baseDir, rel), 'utf8'),
      });
    }
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

export function loadBuiltinSkillsFromDisk(): readonly AiSkillDefinition[] {
  if (cachedBuiltinSkills) return cachedBuiltinSkills;
  if (!fs.existsSync(BUILTIN_SKILLS_DIR)) {
    cachedBuiltinSkills = [];
    return cachedBuiltinSkills;
  }

  const items: AiSkillDefinition[] = [];
  const dirs = fs
    .readdirSync(BUILTIN_SKILLS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  for (const dirName of dirs) {
    const skillMdPath = path.join(BUILTIN_SKILLS_DIR, dirName, 'SKILL.md');
    if (!fs.existsSync(skillMdPath)) continue;
    const raw = fs.readFileSync(skillMdPath, 'utf8');
    const parsed = parseSkillMarkdown(raw, { slug: dirName });
    const references = walkRelativeFiles(path.join(BUILTIN_SKILLS_DIR, dirName, 'references'));
    const contentSha256 = computeSkillContentSha256({
      ...parsed,
      references,
    });
    items.push({
      id: deterministicBuiltinUuid('skill', parsed.slug),
      slug: parsed.slug,
      name: parsed.name,
      description: parsed.description,
      scope: 'org',
      ownerUserId: null,
      ownerLogin: null,
      publishStatus: 'published',
      declaredTools: parsed.declaredTools,
      instructionsMarkdown: parsed.instructionsMarkdown,
      references,
      currentVersion: 1,
      contentSha256,
      enabled: true,
      builtIn: true,
      updatedAt: '2026-12-29T00:00:00.000Z',
    });
  }

  cachedBuiltinSkills = Object.freeze(items);
  return cachedBuiltinSkills;
}

export function computeAgentContentSha256(agent: {
  slug: string;
  name: string;
  description: string;
  category: string;
  role: string;
  systemPrompt: string;
  allowedAppIds: readonly string[];
  toolPolicy: string;
  allowedToolIds: readonly string[];
  skillSlugs?: readonly string[];
  allowedChildAgentSlugs?: readonly string[];
  maxDelegationDepth?: number;
  deliverables: readonly string[];
  starters: readonly unknown[];
}): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        slug: agent.slug,
        name: agent.name,
        description: agent.description,
        category: agent.category,
        role: agent.role,
        systemPrompt: agent.systemPrompt.trim(),
        allowedAppIds: [...agent.allowedAppIds].sort(),
        toolPolicy: agent.toolPolicy,
        allowedToolIds: [...agent.allowedToolIds].sort(),
        skillSlugs: [...(agent.skillSlugs ?? [])].sort(),
        allowedChildAgentSlugs: [...(agent.allowedChildAgentSlugs ?? [])].sort(),
        maxDelegationDepth: agent.maxDelegationDepth ?? 0,
        deliverables: agent.deliverables,
        starters: agent.starters,
      })
    )
    .digest('hex');
}

export function loadBuiltinAgentsFromDisk(): readonly AiAgentDefinition[] {
  if (cachedBuiltinAgents) return cachedBuiltinAgents;
  if (!fs.existsSync(BUILTIN_AGENTS_DIR)) {
    cachedBuiltinAgents = [];
    return cachedBuiltinAgents;
  }

  const items: AiAgentDefinition[] = [];
  const dirs = fs
    .readdirSync(BUILTIN_AGENTS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  for (const dirName of dirs) {
    const jsonPath = path.join(BUILTIN_AGENTS_DIR, dirName, 'agent.json');
    const promptPath = path.join(BUILTIN_AGENTS_DIR, dirName, 'PROMPT.md');
    if (!fs.existsSync(jsonPath) || !fs.existsSync(promptPath)) continue;
    const rawMeta = JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as Record<string, unknown>;
    const systemPrompt = fs.readFileSync(promptPath, 'utf8').trim();
    const candidate = AiAgentDefinitionSchema.parse({
      ...rawMeta,
      id: typeof rawMeta.id === 'string' ? rawMeta.id : deterministicBuiltinUuid('agent', dirName),
      slug: dirName,
      systemPrompt,
      scope: 'org',
      ownerUserId: null,
      ownerLogin: null,
      publishStatus: 'published',
      currentVersion: 1,
      enabled: true,
      builtIn: true,
      contentSha256: '',
    });
    candidate.contentSha256 = computeAgentContentSha256(candidate);
    items.push(candidate);
  }

  cachedBuiltinAgents = Object.freeze(items);
  return cachedBuiltinAgents;
}

export function resolveDefinitionsStorageRoot(config?: Pick<AiApiConfig, 'definitionsStorageDir'>): string {
  return (
    config?.definitionsStorageDir?.trim() ||
    process.env.AI_DEFINITIONS_DIR?.trim() ||
    path.join(os.tmpdir(), 'swhi-ai-definitions')
  );
}

/**
 * Writes an immutable DSH-compatible `SKILL.md` + `references/*` directory snapshot
 * outside the repository (`<storageRoot>/skills/<scope>/<slug>/v<version>/`).
 */
export async function writeImmutableSkillSnapshotToDisk(
  config: Pick<AiApiConfig, 'definitionsStorageDir'> | undefined,
  skill: {
    slug: string;
    scope: AiGovernanceScope;
    version: number;
    name: string;
    description: string;
    declaredTools: readonly string[];
    instructionsMarkdown: string;
    references: readonly AiSkillReferenceFile[];
  }
): Promise<string> {
  const root = resolveDefinitionsStorageRoot(config);
  const relDir = path.posix.join('skills', skill.scope, skill.slug, `v${skill.version}`);
  const absDir = path.join(root, relDir);
  await mkdir(absDir, { recursive: true });

  const skillMdPath = path.join(absDir, 'SKILL.md');
  await writeFile(skillMdPath, renderSkillMarkdown(skill), 'utf8');
  await chmod(skillMdPath, 0o444).catch(() => {});

  for (const ref of skill.references) {
    const cleanRel = ref.path.replace(/^\/+/, '');
    if (!cleanRel || cleanRel.includes('..') || path.isAbsolute(cleanRel)) continue;
    const refTarget = path.join(absDir, 'references', cleanRel);
    await mkdir(path.dirname(refTarget), { recursive: true });
    await writeFile(refTarget, ref.content, 'utf8');
    await chmod(refTarget, 0o444).catch(() => {});
  }
  return relDir;
}

/**
 * Writes an immutable declarative Agent JSON + controlled JSON `preset.patch.json`
 * outside the repository (`<storageRoot>/agents/<scope>/<slug>/v<version>/`).
 * Pure `JSON.stringify` serialization guarantees zero `!!js` YAML code injection.
 */
export async function writeImmutableAgentSnapshotToDisk(
  config: Pick<AiApiConfig, 'definitionsStorageDir'> | undefined,
  agent: AiAgentDefinition
): Promise<string> {
  const root = resolveDefinitionsStorageRoot(config);
  const scope = agent.scope ?? 'org';
  const currentVersion = agent.currentVersion ?? 1;
  const relDir = path.posix.join('agents', scope, agent.slug, `v${currentVersion}`);
  const absDir = path.join(root, relDir);
  await mkdir(absDir, { recursive: true });

  const presetId = `${agent.slug}--v${currentVersion}`;
  const controlledPreset = {
    id: `preset-${presetId}`,
    name: '@deepseek-ai/dsh-agent-preset',
    config: {
      id: presetId,
      plugins: [
        {
          id: 'persona',
          name: '@deepseek-ai/dsh-persona',
          config: {
            prefix: agent.systemPrompt,
            complete: true,
            includeRuntimeContext: false,
          },
        },
      ],
    },
  };

  const agentFile = path.join(absDir, 'agent.json');
  const presetFile = path.join(absDir, 'preset.patch.json');
  await writeFile(agentFile, JSON.stringify(agent, null, 2), 'utf8');
  await writeFile(presetFile, JSON.stringify([controlledPreset], null, 2), 'utf8');
  await chmod(agentFile, 0o444).catch(() => {});
  await chmod(presetFile, 0o444).catch(() => {});
  return relDir;
}
